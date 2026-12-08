"""Same-origin chat relay to the existing n8n workflow; no conversation storage."""
import json, os, urllib.request, urllib.error, threading
from flask import Blueprint, request, jsonify, Response
chat_gateway=Blueprint('chat_gateway',__name__)
CHAT_SLOT=threading.BoundedSemaphore(1)

def forward(message,opener=None):
    endpoint=os.environ.get('HOOHOO_CHAT_URL','https://n8n.tks.co.th/webhook/hoohoo-chat')
    req=urllib.request.Request(endpoint,data=json.dumps({'message':message},ensure_ascii=False).encode('utf-8'),headers={'Content-Type':'application/json','Accept':'application/json, text/plain'})
    with (opener or urllib.request.urlopen)(req,timeout=35) as response:
        body=response.read(262145)
        if len(body)>262144 or not body.strip():raise ValueError('Invalid upstream response')
        return body,response.headers.get('Content-Type','text/plain; charset=utf-8')

@chat_gateway.post('/chat')
def chat():
    data=request.get_json(silent=True)
    message=data.get('message') if isinstance(data,dict) else None
    if not isinstance(message,str) or not message.strip() or len(message)>4000:
        return jsonify(error='กรุณาพิมพ์ข้อความไม่เกิน 4,000 ตัวอักษร'),400
    if not CHAT_SLOT.acquire(blocking=False):
        return jsonify(error="แชทกำลังตอบคำถามอยู่ กรุณารอสักครู่"),429,{"Retry-After":"3"}
    try:
        body,content_type=forward(message.strip())
        return Response(body,status=200,content_type=content_type,headers={'Cache-Control':'no-store'})
    except (OSError,ValueError,urllib.error.URLError):
        return jsonify(error='บริการแชทไม่ตอบกลับ กรุณาลองอีกครั้ง'),502

    finally:
        CHAT_SLOT.release()
