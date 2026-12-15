import tempfile, unittest
from unittest.mock import patch
import numpy as np
try:
 from scipy.signal import welch
except ImportError:
 welch=None
from analysis import FS
from artifact_protocol import SPEECH_ITEMS
from developer_capture import DeveloperCapture, cue_plan
from artifact_explorer import analyze_artifact

class VisualSpeech(unittest.TestCase):
 def test_visual_schedule_and_legacy_preservation(self):
  rows=cue_plan('talking',104,'identification-v6');active=[c for c in rows if c['active']]
  self.assertEqual(len(active),60);self.assertEqual(len(rows),120)
  self.assertFalse(any(c.get('phase')=='listen' or 'spoken' in c for c in rows))
  self.assertEqual([c['label'] for c in active[:20]],[v['label'] for v in SPEECH_ITEMS.values()])
  for i,c in enumerate(rows):
   if c['active']:self.assertEqual(c['duration'],1 if SPEECH_ITEMS[c['action']]['syllables']==2 else .75);self.assertEqual(c['phase'],'read')
   else:self.assertEqual(c['duration'],1)
   if i+1<len(rows):self.assertAlmostEqual(c['onset']+c['duration'],rows[i+1]['onset'])
  self.assertAlmostEqual(rows[-1]['onset']+rows[-1]['duration']-100,112.75)
  self.assertTrue(any(c.get('phase')=='listen' for c in cue_plan('talking',104,'identification-v4')))
 def test_new_protocol_start_and_unchanged_movements(self):
  with tempfile.TemporaryDirectory() as root:
   d=DeveloperCapture(root)
   with patch('developer_capture.time.time',return_value=100):d.start('talking','live',guided='identification-v6')
   self.assertEqual(d.current['action_onset'],104);self.assertEqual(d.current['presentation'],'identification-v6')
  for a in ['blink','eyes','jaw_clench','smile','head_rotation','tongue_movement']:
   self.assertEqual(cue_plan(a,104,'identification-v6'),cue_plan(a,104,'identification-v4'))
 @unittest.skipUnless(welch, "SciPy cross-check runs in the analysis test environment")
 def test_short_utterance_psd_excludes_rest_and_matches_scipy(self):
  cues=cue_plan('talking',104,'identification-v6');cues=[c for c in cues if c['action']=='speech_0']
  for i,c in enumerate(cues):c.update(index=i,onset=104+sum(v['duration'] for v in cues[:i]))
  r=dict(id='fixture',action='talking',started=100,action_onset=104,ends=cues[-1]['onset']+1,presentation='identification-v6',cues=cues)
  r['displayed_cues']=[dict(index=c['index'],displayed_at=c['onset']) for c in cues]
  t=100+np.arange(int((r['ends']-100+3)*FS))/FS;x=np.column_stack([3*np.sin(2*np.pi*80*t)]*4)
  for c in cues:
   if c['active']:
    use=(t>=c['onset'])&(t<c['onset']+c['duration']);x[use]=np.column_stack([8*np.sin(2*np.pi*20*t[use])]*4)
  data=analyze_artifact(r,t,x);self.assertEqual(data['psd_segment_seconds'],.5)
  self.assertEqual(data['spectra'][0]['action']['trial_n'],3)
  first=data['examples'][0]['spectra'][0];self.assertEqual(first['n'],2)
  signal=x[(t>=104)&(t<104.75),0];freq,p=welch(signal,FS,window='hann',nperseg=128,noverlap=64,detrend='constant')
  keep=(freq>=1)&(freq<=100);np.testing.assert_allclose(first['psd'],p[keep],rtol=1e-10,atol=1e-12)
  self.assertEqual(data['frequencies'][np.argmax(first['psd'])],20)
if __name__=='__main__':unittest.main()
