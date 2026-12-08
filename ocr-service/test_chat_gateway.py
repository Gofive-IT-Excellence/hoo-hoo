import io,json,unittest,threading
from unittest.mock import patch
from flask import Flask
from chat_gateway import chat_gateway,forward
class Reply(io.BytesIO):headers={'Content-Type':'text/plain; charset=utf-8'}
class ChatTests(unittest.TestCase):
 def setUp(self):
  app=Flask(__name__);app.register_blueprint(chat_gateway);self.client=app.test_client()
 def test_fixed_upstream_and_message_only(self):
  def opener(req,timeout):
   self.assertEqual(req.full_url,'https://n8n.tks.co.th/webhook/hoohoo-chat');self.assertEqual(timeout,35);self.assertEqual(json.loads(req.data),{'message':'สวัสดี'});return Reply('ตอบกลับจาก n8n'.encode())
  body,_=forward('สวัสดี',opener);self.assertEqual(body.decode(),'ตอบกลับจาก n8n')
 def test_success_and_no_cache(self):
  with patch('chat_gateway.forward',return_value=('สวัสดีค่ะ'.encode(),'text/plain; charset=utf-8')):
   r=self.client.post('/chat',json={'message':'สวัสดี'});self.assertEqual(r.status_code,200);self.assertEqual(r.data.decode(),'สวัสดีค่ะ');self.assertEqual(r.headers['Cache-Control'],'no-store')
 def test_invalid_input_does_not_call_workflow(self):
  with patch('chat_gateway.forward') as proxy:
   for data in [{},[],{'message':''},{'message':123},{'message':'a'*4001}]:self.assertEqual(self.client.post('/chat',json=data).status_code,400)
   proxy.assert_not_called()
 def test_upstream_failure_not_success(self):
  with patch('chat_gateway.forward',side_effect=TimeoutError()):self.assertEqual(self.client.post('/chat',json={'message':'สวัสดี'}).status_code,502)
 def test_busy_chat_rejected_without_blocking_other_requests(self):
  started=threading.Event();release=threading.Event();responses=[]
  def slow(message):
   started.set();release.wait(3);return (b'answer','text/plain')
  with patch('chat_gateway.forward',side_effect=slow) as upstream:
   t=threading.Thread(target=lambda:responses.append(self.client.post('/chat',json={'message':'first'}).status_code));t.start()
   try:
    self.assertTrue(started.wait(1))
    other=self.client.application.test_client().post('/chat',json={'message':'second'})
    self.assertEqual(other.status_code,429);self.assertEqual(other.headers['Retry-After'],'3');self.assertEqual(upstream.call_count,1)
   finally:release.set();t.join(3)
  self.assertEqual(responses,[200])
  with patch('chat_gateway.forward',return_value=(b'next','text/plain')):self.assertEqual(self.client.post('/chat',json={'message':'next'}).status_code,200)
 def test_empty_upstream_is_failure(self):
  with self.assertRaises(ValueError):forward('test',lambda *a,**k:Reply(b''))
if __name__=='__main__':unittest.main()
