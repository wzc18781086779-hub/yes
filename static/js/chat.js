/**
 * 聊天室核心逻辑
 * 处理 WebSocket 通信、消息渲染、特殊指令解析
 */

// 全局变量
let ws = null;
let currentNickname = '';
let isConnected = false;
let messageInput = null;
let sendBtn = null;
let chatMessages = null;

// 工具函数：生成用户头像颜色
function generateAvatarColor(nickname) {
    const colors = [
        'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
        'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
        'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
        'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
        'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
        'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
        'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
    ];
    
    // 根据昵称生成固定颜色
    let hash = 0;
    for (let i = 0; i < nickname.length; i++) {
        hash = nickname.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

// 工具函数：获取昵称首字符
function getNicknameInitial(nickname) {
    if (!nickname) return '?';
    // 处理中文和英文
    const firstChar = nickname.trim()[0];
    return firstChar.toUpperCase();
}

// 工具函数：格式化时间
function formatTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
}

// 工具函数：显示 Toast 提示
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.style.display = 'block';
    
    requestAnimationFrame(() => {
        setTimeout(() => {
            toast.classList.add('show');
        }, 10);
    });
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.style.display = 'none';
        }, 400);
    }, 3000);
}

// 初始化 WebSocket 连接
function initWebSocket() {
    try {
        const serverInfo = JSON.parse(sessionStorage.getItem('chatServer') || '{}');
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${serverInfo.host || '127.0.0.1'}:${serverInfo.port || 8888}/ws`;
        
        ws = new WebSocket(wsUrl);
        
        ws.onopen = () => {
            console.log('WebSocket 连接已建立');
            currentNickname = sessionStorage.getItem('nickname') || 'Unknown';
            
            // 立即发送登录消息
            try {
                ws.send(JSON.stringify({
                    type: 'login',
                    nickname: currentNickname
                }));
            } catch (error) {
                console.error('发送登录消息失败:', error);
            }
        };
        
        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                handleWebSocketMessage(data);
            } catch (error) {
                console.error('解析消息失败:', error);
            }
        };
        
        ws.onerror = (error) => {
            console.error('WebSocket 错误:', error);
            showToast('连接错误，请检查服务器状态', 'error');
        };
        
        ws.onclose = () => {
            console.log('WebSocket 连接已关闭');
            isConnected = false;
            
            // 尝试自动重连（不要立即重连，避免频繁重连）
            setTimeout(() => {
                if (!isConnected) {
                    console.log('尝试重新连接WebSocket...');
                    // 不显示toast，静默重连
                    initWebSocket();
                }
            }, 1000); // 缩短重连延迟到1秒
        };
        
        // 心跳保持连接
        setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 30000);
        
    } catch (error) {
        console.error('初始化 WebSocket 失败:', error);
        showToast('无法连接到服务器', 'error');
    }
}

// 处理 WebSocket 消息
function handleWebSocketMessage(data) {
    switch (data.type) {
        case 'login_success':
            handleLoginSuccess(data);
            break;
        case 'login_failed':
            handleLoginFailed(data);
            break;
        case 'message':
            renderMessage(data);
            break;
        case 'system':
            renderSystemMessage(data);
            break;
        case 'user_list':
            updateUserList(data.users);
            break;
        case 'error':
            // 如果是"请先登录"错误，检查连接状态并尝试重新登录
            if (data.message && data.message.includes('请先登录')) {
                console.log('收到"请先登录"错误，尝试自动恢复连接...');
                
                // 检查WebSocket连接状态
                if (!ws || ws.readyState !== WebSocket.OPEN) {
                    // 连接已断开，尝试重连
                    console.log('连接已断开，尝试重新连接...');
                    isConnected = false;
                    initWebSocket();
                } else {
                    // 连接存在但可能未登录，重新发送登录消息
                    console.log('连接存在，重新发送登录消息...');
                    currentNickname = sessionStorage.getItem('nickname') || 'Unknown';
                    
                    // 等待一小段时间确保连接稳定
                    setTimeout(() => {
                        if (ws && ws.readyState === WebSocket.OPEN) {
                            try {
                                ws.send(JSON.stringify({
                                    type: 'login',
                                    nickname: currentNickname
                                }));
                            } catch (error) {
                                console.error('重新登录失败:', error);
                                initWebSocket();
                            }
                        } else {
                            initWebSocket();
                        }
                    }, 100);
                }
                
                // 不显示错误提示，静默处理
            } else {
                showToast(data.message || '发生错误', 'error');
            }
            break;
        case 'pong':
            // 心跳响应，不做处理
            break;
    }
}

// 处理登录成功
function handleLoginSuccess(data) {
    currentNickname = data.nickname;
    isConnected = true; // 确保连接状态已更新
    
    // 只有在首次登录时才显示toast
    if (!chatMessages.querySelector('.message-item')) {
        showToast('登录成功，欢迎进入聊天室！', 'info');
    }
    
    // 更新用户列表
    if (data.user_list) {
        updateUserList(data.user_list);
    }
    
    // 清除欢迎消息
    const welcomeMsg = chatMessages.querySelector('.welcome-message');
    if (welcomeMsg) {
        welcomeMsg.remove();
    }
}

// 处理登录失败
function handleLoginFailed(data) {
    showToast(data.message || '登录失败', 'error');
    setTimeout(() => {
        window.location.href = '/login';
    }, 2000);
}

// 渲染普通消息
function renderMessage(data) {
    const isOwn = data.nickname === currentNickname;
    const isAI = data.is_ai || false;
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message-item ${isOwn ? 'own' : ''} ${isAI ? 'ai' : ''}`;
    
    const avatarColor = data.avatar_color || generateAvatarColor(data.nickname);
    const initial = getNicknameInitial(data.nickname);
    
    let messageContent = data.content;
    let videoUrl = null;
    
    // 检查 @电影 指令 - 支持多种格式：@电影 url 或 @电影 url 或其他内容
    if (!isAI && messageContent.includes('@电影')) {
        // 匹配 @电影 后面的URL（支持空格或直接跟随）
        // 匹配规则：@电影 后面跟随 URL（可能是完整URL、www开头、或域名格式）
        const urlPattern = /@电影\s+((?:https?:\/\/)?(?:www\.)?[^\s]+)/i;
        const urlMatch = messageContent.match(urlPattern);
        
        if (urlMatch && urlMatch[1]) {
            videoUrl = urlMatch[1].trim();
            
            // 移除@电影指令和URL部分，保留其他内容（如果有）
            messageContent = messageContent.replace(/@电影\s+[^\s]+/, '').trim();
            
            // 如果URL没有协议，自动添加http://
            if (videoUrl && !videoUrl.match(/^https?:\/\//i)) {
                // 如果以www.开头，添加http://
                if (videoUrl.match(/^www\./i)) {
                    videoUrl = 'http://' + videoUrl;
                } else {
                    // 其他情况也添加http://
                    videoUrl = 'http://' + videoUrl;
                }
            }
        }
    }
    
    messageDiv.innerHTML = `
        <div class="message-avatar" style="background: ${avatarColor}">
            ${initial}
        </div>
        <div class="message-content">
            <div class="message-header">
                <span class="message-nickname">${escapeHtml(data.nickname)}</span>
                <span class="message-time">${formatTime(data.timestamp)}</span>
            </div>
            <div class="message-bubble">
                ${messageContent ? renderMessageContent(messageContent) : ''}
                ${videoUrl ? renderVideoIframe(videoUrl) : ''}
            </div>
        </div>
    `;
    
    chatMessages.appendChild(messageDiv);
    scrollToBottom();
}

// 渲染消息内容（支持换行和链接）
function renderMessageContent(content) {
    if (!content) return '';
    
    // 转义 HTML
    let html = escapeHtml(content);
    
    // 将换行符转换为 <br>
    html = html.replace(/\n/g, '<br>');
    
    // 检测 URL 并转换为链接
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    html = html.replace(urlRegex, '<a href="$1" target="_blank" style="color: inherit; text-decoration: underline;">$1</a>');
    
    // 处理 Emoji（简单的 emoji 渲染）
    html = html.replace(/([\u{1F300}-\u{1F9FF}])/gu, '<span class="emoji-inline">$1</span>');
    
    return `<p>${html}</p>`;
}

// 渲染视频 iframe
function renderVideoIframe(url) {
    if (!url) return '';
    
    // 清理并验证URL
    const parsedUrl = url.trim();
    
    // 构建解析地址：解析地址 + url
    // 解析地址：https://jx.m3u8.tv/jiexi/?url=
    const parseBaseUrl = 'https://jx.m3u8.tv/jiexi/?url=';
    const iframeSrc = parseBaseUrl + encodeURIComponent(parsedUrl);
    
    return `
        <div class="video-container">
            <iframe 
                src="${iframeSrc}" 
                width="400"
                height="400"
                allowfullscreen 
                frameborder="0"
                loading="lazy"
                scrolling="no"
                style="border: none; display: block;"
            ></iframe>
        </div>
    `;
}

// 渲染系统消息
function renderSystemMessage(data) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message-item system';
    
    messageDiv.innerHTML = `
        <div class="message-content">
            <div class="message-bubble">
                ${escapeHtml(data.content)}
            </div>
        </div>
    `;
    
    chatMessages.appendChild(messageDiv);
    scrollToBottom();
}

// 更新用户列表
function updateUserList(users) {
    const userList = document.getElementById('userList');
    const userCount = document.getElementById('userCount');
    
    if (!userList || !userCount) return;
    
    userCount.textContent = users.length;
    
    if (users.length === 0) {
        userList.innerHTML = '<div class="empty-users"><span>暂无在线用户</span></div>';
        return;
    }
    
    userList.innerHTML = users.map(user => {
        const avatarColor = generateAvatarColor(user.nickname);
        const initial = getNicknameInitial(user.nickname);
        const isOwn = user.nickname === currentNickname;
        
        return `
            <div class="user-item ${isOwn ? 'own' : ''}">
                <div class="user-avatar" style="background: ${avatarColor}">
                    ${initial}
                </div>
                <div class="user-info">
                    <div class="user-name">${escapeHtml(user.nickname)}${isOwn ? ' (我)' : ''}</div>
                </div>
                <div class="user-status"></div>
            </div>
        `;
    }).join('');
}

// 发送消息
function sendMessage() {
    const content = messageInput.value.trim();
    if (!content) {
        return;
    }
    
    // 检查连接状态
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        console.log('WebSocket连接未建立，尝试重新连接...');
        // 不显示toast，静默重连，避免打扰用户
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
            initWebSocket();
        }
        
        // 保存消息，等待连接恢复后发送
        const pendingMessage = content;
        
        // 等待连接建立后再发送（最多等待2秒）
        let retryCount = 0;
        const checkAndSend = () => {
            if (ws && ws.readyState === WebSocket.OPEN && isConnected) {
                // 连接已建立，发送消息
                try {
                    ws.send(JSON.stringify({
                        type: 'chat',
                        content: pendingMessage
                    }));
                    
                    // 清空输入框
                    messageInput.value = '';
                    messageInput.focus();
                } catch (error) {
                    console.error('发送消息失败:', error);
                }
            } else if (retryCount < 20) { // 等待最多2秒（20 * 100ms）
                retryCount++;
                setTimeout(checkAndSend, 100);
            } else {
                // 超时，恢复输入框内容，让用户重试
                messageInput.value = pendingMessage;
                showToast('连接超时，请重试', 'error');
            }
        };
        
        setTimeout(checkAndSend, 300); // 等待300ms后开始检查
        return;
    }
    
    // 连接正常，直接发送消息
    try {
        ws.send(JSON.stringify({
            type: 'chat',
            content: content
        }));
        
        // 清空输入框
        messageInput.value = '';
        messageInput.focus();
    } catch (error) {
        console.error('发送消息失败:', error);
        // 尝试重新连接
        initWebSocket();
        // 恢复输入框内容
        messageInput.value = content;
    }
}

// 滚动到底部
function scrollToBottom() {
    if (chatMessages) {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
}

// HTML 转义
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 初始化 Emoji 选择器
function initEmojiPicker() {
    const emojiBtn = document.getElementById('emojiBtn');
    const emojiPicker = document.getElementById('emojiPicker');
    const emojiItems = emojiPicker?.querySelectorAll('.emoji-item');
    
    if (!emojiBtn || !emojiPicker || !emojiItems) return;
    
    // 切换显示
    emojiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isVisible = emojiPicker.style.display !== 'none';
        emojiPicker.style.display = isVisible ? 'none' : 'block';
    });
    
    // 点击外部关闭
    document.addEventListener('click', (e) => {
        if (!emojiPicker.contains(e.target) && e.target !== emojiBtn) {
            emojiPicker.style.display = 'none';
        }
    });
    
    // 选择 Emoji
    emojiItems.forEach(item => {
        item.addEventListener('click', () => {
            const emoji = item.textContent.trim();
            if (messageInput) {
                messageInput.value += emoji;
                messageInput.focus();
                emojiPicker.style.display = 'none';
            }
        });
    });
}

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    // 检查是否已登录
    const nickname = sessionStorage.getItem('nickname');
    const serverInfo = sessionStorage.getItem('chatServer');
    
    if (!nickname || !serverInfo) {
        showToast('请先登录', 'error');
        setTimeout(() => {
            window.location.href = '/login';
        }, 1500);
        return;
    }
    
    // 获取 DOM 元素
    messageInput = document.getElementById('messageInput');
    sendBtn = document.getElementById('sendBtn');
    chatMessages = document.getElementById('chatMessages');
    
    // 绑定事件
    sendBtn?.addEventListener('click', sendMessage);
    
    messageInput?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    
    // 初始化 Emoji 选择器
    initEmojiPicker();
    
    // 初始化 WebSocket
    initWebSocket();
    
    // 聚焦输入框
    messageInput?.focus();
});

