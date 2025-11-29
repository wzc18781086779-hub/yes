#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
DaiP 智能聊天室服务器
基于 Tornado WebSocket 实现实时多人聊天
"""

import json
import logging
import re
import random
import time
from datetime import datetime
from tornado import web, websocket, ioloop
from tornado.options import define, options

# 配置日志
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# 全局变量
connected_clients = {}  # {websocket: {'nickname': str, 'join_time': datetime}}
message_history = []  # 消息历史记录
MAX_HISTORY = 100  # 最多保存100条历史消息

# 加载配置文件
try:
    with open('config.json', 'r', encoding='utf-8') as f:
        CONFIG = json.load(f)
except FileNotFoundError:
    CONFIG = {
        "server": {"host": "127.0.0.1", "port": 8888, "debug": True},
        "chat": {"max_message_length": 1000, "heartbeat_interval": 30}
    }
    logger.warning("config.json not found, using default config")


class ChatWebSocketHandler(websocket.WebSocketHandler):
    """WebSocket 处理器 - 处理实时聊天连接"""
    
    def check_origin(self, origin):
        """允许跨域（局域网环境）"""
        return True
    
    def open(self):
        """WebSocket 连接打开"""
        logger.info(f"New WebSocket connection: {self.request.remote_ip}")
        # 连接时不立即加入，等待登录消息
    
    def on_close(self):
        """WebSocket 连接关闭"""
        if self in connected_clients:
            nickname = connected_clients[self]['nickname']
            del connected_clients[self]
            
            # 广播用户退出消息
            self.broadcast_system_message(f"{nickname} 离开了聊天室")
            self.broadcast_user_list()
            logger.info(f"User {nickname} disconnected")
    
    def on_message(self, message):
        """处理收到的消息"""
        try:
            data = json.loads(message)
            msg_type = data.get('type')
            
            if msg_type == 'login':
                self.handle_login(data)
            elif msg_type == 'chat':
                self.handle_chat_message(data)
            elif msg_type == 'ping':
                self.write_message(json.dumps({'type': 'pong'}))
        except json.JSONDecodeError:
            logger.error(f"Invalid JSON message: {message}")
        except Exception as e:
            logger.error(f"Error processing message: {e}")
            self.write_message(json.dumps({
                'type': 'error',
                'message': str(e)
            }))
    
    def handle_login(self, data):
        """处理登录请求"""
        nickname = data.get('nickname', '').strip()
        
        if not nickname:
            self.write_message(json.dumps({
                'type': 'login_failed',
                'message': '昵称不能为空'
            }))
            return
        
        # 检查昵称是否已存在
        existing_nicknames = {info['nickname'] for info in connected_clients.values()}
        if nickname in existing_nicknames:
            self.write_message(json.dumps({
                'type': 'login_failed',
                'message': f'昵称 "{nickname}" 已被使用，请换一个'
            }))
            return
        
        # 登录成功
        connected_clients[self] = {
            'nickname': nickname,
            'join_time': datetime.now()
        }
        
        # 发送登录成功消息
        self.write_message(json.dumps({
            'type': 'login_success',
            'nickname': nickname,
            'user_list': self.get_user_list()
        }))
        
        # 发送历史消息
        for msg in message_history[-50:]:  # 只发送最近50条
            self.write_message(json.dumps(msg))
        
        # 广播新用户加入
        self.broadcast_system_message(f"{nickname} 加入了聊天室")
        self.broadcast_user_list()
        
        logger.info(f"User {nickname} logged in successfully")
    
    def handle_chat_message(self, data):
        """处理聊天消息"""
        if self not in connected_clients:
            self.write_message(json.dumps({
                'type': 'error',
                'message': '请先登录'
            }))
            return
        
        nickname = connected_clients[self]['nickname']
        content = data.get('content', '').strip()
        
        if not content:
            return
        
        # 检查消息长度
        max_len = CONFIG.get('chat', {}).get('max_message_length', 1000)
        if len(content) > max_len:
            content = content[:max_len]
        
        # 创建消息对象
        message = {
            'type': 'message',
            'nickname': nickname,
            'content': content,
            'timestamp': datetime.now().isoformat(),
            'message_id': f"{time.time()}_{random.randint(1000, 9999)}"
        }
        
        # 保存到历史
        message_history.append(message)
        if len(message_history) > MAX_HISTORY:
            message_history.pop(0)
        
        # 广播消息
        self.broadcast_message(message)
        
        # 检查特殊指令
        self.check_special_commands(content, nickname)
    
    def check_special_commands(self, content, sender_nickname):
        """检查并处理特殊指令"""
        # @川小农 指令
        if content.startswith('@川小农'):
            # 延迟0.2-0.5秒后发送AI回复，让回复更快
            import threading
            def delayed_ai_reply():
                time.sleep(random.uniform(0.2, 0.5))
                ai_response = self.generate_ai_response(content)
                ai_message = {
                    'type': 'message',
                    'nickname': '川小农',
                    'content': ai_response,
                    'timestamp': datetime.now().isoformat(),
                    'message_id': f"ai_{time.time()}_{random.randint(1000, 9999)}",
                    'is_ai': True,
                    'avatar_color': 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                }
                message_history.append(ai_message)
                if len(message_history) > MAX_HISTORY:
                    message_history.pop(0)
                self.broadcast_message(ai_message)
            
            threading.Thread(target=delayed_ai_reply, daemon=True).start()
    
    def generate_ai_response(self, user_message):
        """生成AI回复（Mock数据）"""
        # 输入@川小农指令后，自动回复固定消息
        return "你好我是川小农，需要我陪你聊天吗"
    
    def broadcast_message(self, message):
        """广播消息给所有连接的客户端"""
        message_json = json.dumps(message, ensure_ascii=False)
        disconnected = []
        
        for client in connected_clients:
            try:
                client.write_message(message_json)
            except:
                disconnected.append(client)
        
        # 清理断开的连接
        for client in disconnected:
            if client in connected_clients:
                del connected_clients[client]
    
    def broadcast_system_message(self, text):
        """广播系统消息"""
        system_msg = {
            'type': 'system',
            'content': text,
            'timestamp': datetime.now().isoformat()
        }
        self.broadcast_message(system_msg)
    
    def broadcast_user_list(self):
        """广播用户列表更新"""
        user_list_msg = {
            'type': 'user_list',
            'users': self.get_user_list()
        }
        self.broadcast_message(user_list_msg)
    
    def get_user_list(self):
        """获取当前在线用户列表"""
        return [
            {
                'nickname': info['nickname'],
                'join_time': info['join_time'].isoformat()
            }
            for info in connected_clients.values()
        ]


class MainHandler(web.RequestHandler):
    """主页面处理器"""
    def get(self):
        self.redirect("/login")


class LoginHandler(web.RequestHandler):
    """登录页面处理器"""
    def get(self):
        self.render("login.html", config=CONFIG)


class ChatHandler(web.RequestHandler):
    """聊天页面处理器"""
    def get(self):
        self.render("chat.html", config=CONFIG)


def make_app():
    """创建Tornado应用"""
    settings = {
        "template_path": "templates",
        "static_path": "static",
        "debug": CONFIG.get('server', {}).get('debug', False),
    }
    
    return web.Application([
        (r"/", MainHandler),
        (r"/login", LoginHandler),
        (r"/chat", ChatHandler),
        (r"/ws", ChatWebSocketHandler),
    ], **settings)


def main():
    """主函数"""
    server_config = CONFIG.get('server', {})
    host = server_config.get('host', '127.0.0.1')
    port = server_config.get('port', 8888)
    
    app = make_app()
    app.listen(port, host)
    
    logger.info(f"🚀 DaiP 智能聊天室服务器启动成功！")
    logger.info(f"📡 服务器地址: http://{host}:{port}")
    logger.info(f"🔗 登录页面: http://{host}:{port}/login")
    
    try:
        ioloop.IOLoop.current().start()
    except KeyboardInterrupt:
        logger.info("服务器正在关闭...")


if __name__ == "__main__":
    main()

