/**
 * 登录页面逻辑
 */

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('loginForm');
    const nicknameInput = document.getElementById('nickname');
    const serverSelect = document.getElementById('server');
    const serverCustomInput = document.getElementById('serverCustom');
    const loginBtn = document.getElementById('loginBtn');
    const errorToast = document.getElementById('errorToast');
    
    // 显示错误提示
    function showError(message) {
        errorToast.textContent = message;
        errorToast.style.display = 'block';
        errorToast.classList.add('show');
        
        setTimeout(() => {
            errorToast.classList.remove('show');
            setTimeout(() => {
                errorToast.style.display = 'none';
            }, 400);
        }, 3000);
    }

    // 监听服务器选择变化
    if (serverSelect && serverCustomInput) {
        serverSelect.addEventListener('change', (e) => {
            if (e.target.value === 'custom') {
                serverCustomInput.style.display = 'block';
                serverCustomInput.required = true;
                serverCustomInput.focus();
            } else {
                serverCustomInput.style.display = 'none';
                serverCustomInput.required = false;
                serverCustomInput.value = '';
            }
        });
    }
    
    // 表单提交处理
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const nickname = nicknameInput.value.trim();
        let server = serverSelect.value.trim();
        
        // 如果选择了手动输入，使用自定义输入框的值
        if (server === 'custom') {
            server = serverCustomInput.value.trim();
        }
        
        if (!nickname) {
            showError('请输入昵称');
            nicknameInput.focus();
            return;
        }
        
        if (!server || server === 'custom') {
            showError('请选择或输入服务器地址');
            if (server === 'custom') {
                serverCustomInput.focus();
            } else {
                serverSelect.focus();
            }
            return;
        }
        
        // 验证服务器地址格式
        const serverPattern = /^[\w\.-]+:\d+$/;
        if (!serverPattern.test(server)) {
            showError('服务器地址格式不正确（应为 host:port）');
            if (serverSelect.value === 'custom') {
                serverCustomInput.focus();
            } else {
                serverSelect.focus();
            }
            return;
        }
        
        // 禁用按钮，显示加载状态
        loginBtn.disabled = true;
        loginBtn.querySelector('.btn-text').style.display = 'none';
        loginBtn.querySelector('.btn-loader').style.display = 'inline-block';
        
        try {
            // 存储服务器地址到 sessionStorage
            const [host, port] = server.split(':');
            sessionStorage.setItem('chatServer', JSON.stringify({ host, port }));
            sessionStorage.setItem('nickname', nickname);
            
            // 延迟一下让用户看到加载效果，然后跳转
            await new Promise(resolve => setTimeout(resolve, 500));
            
            // 跳转到聊天页面
            window.location.href = '/chat';
        } catch (error) {
            console.error('登录错误:', error);
            showError('登录失败，请重试');
            loginBtn.disabled = false;
            loginBtn.querySelector('.btn-text').style.display = 'inline';
            loginBtn.querySelector('.btn-loader').style.display = 'none';
        }
    });
    
    // 回车键快捷提交
    nicknameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            serverSelect.focus();
        }
    });
    
    if (serverCustomInput) {
        serverCustomInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                form.dispatchEvent(new Event('submit'));
            }
        });
    }
    
    // 聚焦到昵称输入框
    nicknameInput.focus();
});

