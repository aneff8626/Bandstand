import json,tempfile,time,unittest
from unittest.mock import patch
import numpy as np
from analysis import FS
from developer_capture import DeveloperCapture
from artifact_preview import preview_artifact,MAX_PREVIEW_TRIALS
from artifact_explorer import analyze_artifact

class BoundedPreview(unittest.TestCase):
 def fixture(self,root):
  capture=DeveloperCapture(root)
  with patch('developer_capture.time.time',return_value=100):capture.start('talking','live',guided='identification-v6')
  record=capture.current
  record['displayed_cues']=[dict(index=c['index'],displayed_at=c['onset']) for c in record['cues']]
  t=np.arange(100,record['ends'],1/FS);raw=np.column_stack([2*np.sin(2*np.pi*10*t+i) for i in range(4)])
  for c in record['cues']:
   if c['active']:raw[(t>=c['onset'])&(t<c['onset']+c['duration'])]*=3
  from analysis import Filters
  capture.add(t,raw,raw,notched=Filters(notch_only=True).process(raw))
  return capture,record,t,raw
 def test_speech_preview_is_bounded_and_never_computes_ersp(self):
  with tempfile.TemporaryDirectory() as root:
   capture,record,t,raw=self.fixture(root)
   with patch('artifact_explorer.trial_power',side_effect=AssertionError('No ERSP in Run')),patch('artifact_explorer.explore_artifact',side_effect=AssertionError('No full saved analysis in Run')):
    started=time.perf_counter();live=capture.live_results(record['id']);duration=time.perf_counter()-started
    self.assertEqual(live['mode'],'power');self.assertEqual(live['completed_cues'],MAX_PREVIEW_TRIALS)
    self.assertNotIn('ersp',live);self.assertNotIn('examples',live);self.assertNotIn('by_condition',live)
    self.assertLess(len(json.dumps(live)),200000)
    with patch('developer_capture.time.time',return_value=record['ends']):capture.finish()
    finished=capture.live_results(record['id']);self.assertEqual(finished,live)
    self.assertIs(capture.live_results(record['id']),finished)
    print('60-utterance preview seconds:',round(duration,4),'bytes:',len(json.dumps(live)))
 def test_selected_saved_analysis_retains_same_group_and_reduces_payload(self):
  with tempfile.TemporaryDirectory() as root:
   capture,r,t,x=self.fixture(root)
   quick=analyze_artifact(r,t,x,stage='waveform',selection='speech_0')
   self.assertEqual(list(quick['by_condition']),['speech_0']);self.assertIn('speech_19',quick['conditions'])
   selected=analyze_artifact(r,t,x,stage='full',selection='speech_0',trial_index=1)
   expected=analyze_artifact(r,t,x,stage='full',condition='speech_0')
   actual=selected['by_condition']['speech_0']
   self.assertEqual(actual['ersp'],expected['ersp'])
   self.assertEqual(actual['examples'][1]['ersp'],expected['examples'][1]['ersp'])
   self.assertFalse(actual['examples'][0]['ersp']);self.assertFalse(actual['examples'][2]['ersp'])
if __name__=='__main__':unittest.main()

class PreviewNotch(unittest.TestCase):
 def test_shared_live_notch_defaults_on_can_bypass_and_keeps_raw(self):
  from analysis import Filters
  with tempfile.TemporaryDirectory() as root:
   capture=DeveloperCapture(root)
   with patch('developer_capture.time.time',return_value=100):capture.start('eyes','live',guided='identification-v6')
   r=capture.current;key=r['id']
   r['displayed_cues']=[dict(index=c['index'],displayed_at=c['onset']) for c in r['cues']]
   t=np.arange(100,r['ends']+.1,1/FS)
   x=np.tile((80*np.sin(2*np.pi*60*t)+12*np.sin(2*np.pi*10*t))[:,None],(1,4))
   original=x.copy()
   capture.add(t,x,x,notched=Filters(notch_only=True).process(x))
   with patch('analysis.Filters.process',side_effect=AssertionError('do not refilter the recording')):
    preview=capture.live_results(key)
    raw=capture.live_results(key,notch=False)
    self.assertTrue(preview['notch']);self.assertFalse(raw['notch'])
    self.assertEqual(capture.live_results(key),preview)
   def power(result,hz):return abs(np.fft.rfft(result['waveform'][0]['mean'])[hz*2])
   self.assertLess(power(preview,60),power(raw,60)*.01)
   self.assertAlmostEqual(power(preview,10)/power(raw,10),1,places=3)
   np.testing.assert_array_equal(x,original)
   with patch('developer_capture.time.time',return_value=r['ends']):capture.finish()
   with np.load(capture.root/(key+'.npz')) as d:np.testing.assert_array_equal(d['raw'],original[t<=r['ends']])
