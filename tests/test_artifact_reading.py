import tempfile,unittest
from unittest.mock import patch
import numpy as np
from developer_capture import DeveloperCapture
from artifact_explorer import artifact_completion
from artifact_time_frequency import trial_power,pack_ersp,TIMES
from analysis import FS

class ArtifactReading(unittest.TestCase):
 def test_reading_delay_then_quiet_and_countdown(self):
  with tempfile.TemporaryDirectory() as root:
   d=DeveloperCapture(root)
   with patch('developer_capture.time.time',return_value=100):d.start('jaw_clench','live',guided='identification-v5',reading_seconds=12)
   c=d.current;self.assertEqual(c['quiet_started'],112);self.assertEqual(c['action_onset'],116);self.assertEqual(c['cues'][0]['onset'],116)
   self.assertEqual(artifact_completion(c),0)
   c['displayed_cues']=[dict(index=v['index'],displayed_at=v['onset']) for v in c['cues']];c['stopped_at']=c['ends']
   self.assertEqual(artifact_completion(c),100)
   c['stopped_at']=c['action_onset']+.1;self.assertEqual(artifact_completion(c),0)
 def test_invalid_delay_does_not_start_capture(self):
  with tempfile.TemporaryDirectory() as root:
   d=DeveloperCapture(root)
   with self.assertRaises(ValueError):d.start('blink','live',guided='identification-v5',reading_seconds=float('nan'))
   self.assertIsNone(d.current)
 def test_absolute_power_survives_missing_baseline_without_filling_gap(self):
  t=np.arange(-2*FS,4*FS)/FS;x=np.sin(2*np.pi*20*t);keep=~((t>-.7)&(t<-.4))
  result=pack_ersp([trial_power(t[keep],x[keep],0)])
  self.assertIsNone(result['db']);self.assertEqual(result['absolute_n'],1)
  self.assertIsNotNone(result['absolute_db'][9][np.argmin(abs(TIMES-1))])
  self.assertIsNone(result['absolute_db'][9][np.argmin(abs(TIMES+.5))])
 def test_single_trial_relative_power_needs_no_second_condition(self):
  t=np.arange(-2*FS,4*FS)/FS;x=np.sin(2*np.pi*20*t);x[t>=0]*=2
  result=pack_ersp([trial_power(t,x,0)])
  self.assertEqual(result['n'],1);self.assertAlmostEqual(result['db'][9][np.argmin(abs(TIMES-1))],10*np.log10(4),places=6)
if __name__=='__main__':unittest.main()
