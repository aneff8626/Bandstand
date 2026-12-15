"""Recording intent survives EEG loss; gaps cannot become training examples."""
import ast,json,tempfile,time,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock,patch
import numpy as np
from typing_lab import TypingLab
from analysis import FS

class WritingReconnectTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.lab=TypingLab(self.tmp.name)
  with patch('typing_lab.time.time',return_value=100):self.lab.start(capture='system')
  self.addCleanup(self.lab.stop)
 def data(self,start,seconds=1):
  t=start+np.arange(int(FS*seconds))/FS
  return t,np.column_stack([7*np.sin(2*np.pi*(8+i)*t) for i in range(4)])
 def ingest(self,start,seconds=1):
  t,x=self.data(start,seconds)
  with patch('typing_lab.time.time',return_value=float(t[-1])):self.lab.ingest(t,x,x)
  return t,x
 def test_disconnect_reconnect_keeps_session_and_rejects_pending_word(self):
  self.ingest(100)
  with patch('typing_lab.time.time',return_value=101):self.lab.event(dict(kind='onset',id='partial',onset=101),[],[],[])
  ident=self.lab.session['id'];self.lab.prediction={'word':'old'}
  with patch('typing_lab.time.time',return_value=104):
   self.lab.signal_interrupted();self.lab.signal_interrupted()
   self.lab.event(dict(kind='onset',id='gap',onset=104),[],[],[])
  self.assertTrue(self.lab.running);self.assertTrue(self.lab.status()['signal_paused'])
  self.assertEqual(self.lab.session['eeg_interruptions'],1);self.assertFalse(self.lab.pending)
  self.assertIsNone(self.lab.prediction);self.assertFalse(any(self.lab.rows[-1]['accepted'].values()))
  self.assertFalse(self.lab.rawfile.closed)
  self.ingest(130,3)
  self.assertFalse(self.lab.signal_paused);self.assertEqual(self.lab.session['id'],ident)
  self.assertNotIn('ended',self.lab.session)
  # No poll is required to resume; only new samples, not a Bluetooth status.
  self.lab.eventfile.flush();events=[json.loads(l) for l in (self.lab.directory/'events.jsonl').read_text().splitlines()]
  self.assertEqual(sum(e['kind']=='eeg_resumed' for e in events),1)
 def test_packet_gap_without_ui_poll_also_marks_interruption(self):
  self.ingest(100);self.ingest(110)
  self.assertEqual(self.lab.session['eeg_interruptions'],1)
  self.assertEqual(self.lab.signal_start,110);self.assertTrue(self.lab.running)
 def test_context_cannot_borrow_data_before_reconnect(self):
  old,ox=self.ingest(100,3);new,nx=self.ingest(130,3)
  self.lab.sequence_model=Mock();self.lab.sequence_model.predict.return_value={'candidates':[{'text':'test'}]}
  with patch('typing_lab.context_tokens',return_value=([],[],[],{'usable':False})) as tokens,patch('typing_lab.time.time',return_value=133):
   self.lab.live_predict(np.r_[old,new],np.r_[ox,nx],np.r_[ox,nx])
  np.testing.assert_array_equal(tokens.call_args.args[0],new)
  self.lab.sequence_model.predict.assert_not_called()
 def test_fresh_context_resumes_predictions_without_a_new_start(self):
  self.ingest(100);self.lab.signal_interrupted()
  self.lab.sequence_model=Mock();self.lab.sequence_model.predict.return_value={'candidates':[{'text':'fresh match'}]}
  t,x=self.ingest(130,4)
  with patch('typing_lab.time.time',return_value=134):self.lab.live_predict(t,x,x)
  self.lab.sequence_model.predict.assert_called_once()
  self.assertEqual(self.lab.prediction['candidates'][0]['text'],'fresh match')
  self.assertTrue(self.lab.prediction['live']);self.assertTrue(self.lab.running)
 def test_explicit_stop_cancels_recovery(self):
  self.ingest(100);self.lab.signal_interrupted();self.lab.stop('Stopped by writer')
  before=(self.lab.directory/'events.jsonl').read_text()
  self.lab.signal_interrupted('Headset reconnecting');self.ingest(120)
  self.assertFalse(self.lab.running);self.assertTrue(self.lab.rawfile.closed)
  self.assertEqual((self.lab.directory/'events.jsonl').read_text(),before)
  self.assertEqual(self.lab.session['stop_reason'],'Stopped by writer')
 def test_native_reconnect_does_not_stop_or_restart_capture(self):
  from engine import Engine
  with patch('engine.ROOT',Path(self.tmp.name)),patch('engine.DATA_ROOT',Path(self.tmp.name)/'engine-data'):
   e=Engine();e.typing=self.lab;e.source='live'
   module=ast.parse(Path('desktop_service.py').read_text());dispatch=next(n for n in module.body if isinstance(n,ast.FunctionDef) and n.name=='dispatch')
   ns={'engine':e,'update_guard':SimpleNamespace(check=lambda path:None),'time':time}
   exec(compile(ast.Module(body=[dispatch],type_ignores=[]),'desktop_service.py','exec'),ns)
   self.ingest(100)
   with patch('engine.time.time',return_value=104):e.snapshot()
   self.assertTrue(self.lab.signal_paused)
   ns['dispatch']('bluetooth_native',{'type':'status','state':'connecting'})
   ns['dispatch']('bluetooth_native',{'type':'status','state':'connected'})
   self.assertTrue(self.lab.running);self.assertTrue(self.lab.signal_paused)
   self.ingest(110)
   self.assertFalse(self.lab.signal_paused)
   self.lab.stop('Left the Run tab')
   ns['dispatch']('bluetooth_native',{'type':'status','state':'connecting'})
   self.assertFalse(self.lab.running)

if __name__=='__main__':unittest.main()
