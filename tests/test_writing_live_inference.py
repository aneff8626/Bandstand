"""Idle writing inference must use fresh EEG, without inventing training labels."""
import tempfile, unittest
from pathlib import Path
from unittest.mock import Mock, patch
import numpy as np
from typing_lab import TypingLab

class IdleWritingInference(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.lab=TypingLab(Path(self.tmp.name));self.lab.running=True
  self.lab.session={'history_seconds':30};self.lab.sequence_model=Mock()
  self.lab.sequence_model.predict.return_value={'candidates':[{'text':'historical phrase','similarity':.6}]}
  self.t=np.arange(256*35)/256+100
  self.x=np.column_stack([8*np.sin(2*np.pi*(8+i)*self.t) for i in range(4)])
 def test_idle_eeg_predicts_without_creating_word_labels(self):
  with patch('typing_lab.time.time',return_value=200):self.lab.live_predict(self.t,self.x,self.x)
  self.lab.sequence_model.predict.assert_called_once()
  self.assertTrue(self.lab.prediction['live']);self.assertEqual(self.lab.prediction['eeg_cutoff'],self.t[-1])
  self.assertFalse(self.lab.pending);self.assertFalse(self.lab.rows);self.assertEqual(self.lab.total_words,0)
  with patch('typing_lab.time.time',return_value=200.5):self.lab.live_predict(self.t,self.x,self.x)
  self.lab.sequence_model.predict.assert_called_once()
 def test_stopped_and_untrained_do_not_infer(self):
  self.lab.running=False;self.lab.live_predict(self.t,self.x,self.x)
  self.lab.sequence_model.predict.assert_not_called()
  self.lab.running=True;self.lab.sequence_model=None;self.lab.live_predict(self.t,self.x,self.x)
  self.assertIsNone(self.lab.prediction)
 def test_flat_signal_abstains(self):
  with patch('typing_lab.time.time',return_value=200):self.lab.live_predict(self.t,self.x*0,self.x*0)
  self.lab.sequence_model.predict.assert_not_called();self.assertEqual(self.lab.prediction['candidates'],[])
if __name__=='__main__':unittest.main()
