import unittest,tempfile,json
from unittest.mock import patch
import numpy as np
from analysis import FS
from developer_capture import cue_plan,DeveloperCapture
from artifact_protocol import SPEECH_ITEMS
from artifact_display import mean_interval,filter_recording
from artifact_explorer import analyze_artifact,explore_artifact

class Identification(unittest.TestCase):
 def test_speech_inventory_repetitions_and_response_separation(self):
  cues=cue_plan('talking',104,'identification-v4');responses=[c for c in cues if c['active']]
  self.assertEqual([c['label'] for c in responses[:20]],['1','2','3','4','5','A','B','C','D','E','pop','sun','moon','fish','chew','paper','turtle','cookie','lemon','zebra'])
  self.assertEqual(len(responses),60)
  for i,c in enumerate(cues):
   self.assertAlmostEqual(c['onset']+c['duration'],cues[i+1]['onset'] if i+1<len(cues) else c['onset']+c['duration'])
   if c['active']:self.assertEqual(cues[i-1]['phase'],'listen');self.assertFalse(cues[i+1]['active'])
  self.assertEqual(SPEECH_ITEMS['speech_14']['manner'],'affricate')
  self.assertEqual(SPEECH_ITEMS['speech_17']['place'],'velar')
 def test_blink_pulses_and_smile_alternation(self):
  blink=cue_plan('blink',104,'identification-v4');self.assertEqual(len(blink),10)
  self.assertTrue(all(c['duration']==.15 and c['impulse'] for c in blink if c['active']))
  smile=cue_plan('smile',104,'identification-v4')
  self.assertEqual([c['action'] for c in smile if c['active']],['smile_teeth','smile_closed']*3)
 def test_start_and_saved_duration(self):
  with tempfile.TemporaryDirectory() as root:
   d=DeveloperCapture(root)
   with patch('developer_capture.time.time',return_value=100):d.start('blink','live',guided='identification-v4')
   self.assertEqual(d.current['action_onset'],104);self.assertAlmostEqual(d.current['ends'],114)
 def test_t_interval_repetitions_not_samples(self):
  out=mean_interval([[1,2],[2,4],[3,6]])
  self.assertEqual(out['n'],3);np.testing.assert_allclose(out['mean'],[2,4])
  self.assertAlmostEqual(out['ci95'][0],4.3026527299/np.sqrt(3),places=7)
  self.assertIsNone(mean_interval([[1,2]])['ci95'])
 def fixture(self):
  # Two utterances repeated three times; distinct initial places/manners.
  cues=cue_plan('talking',104,'identification-v4')
  chosen=[c for c in cues if c['action'] in ('speech_10','speech_13')]
  for i,c in enumerate(chosen):c.update(index=i,onset=104+sum(v['duration'] for v in chosen[:i]))
  r=dict(id='test',action='talking',started=100,action_onset=104,ends=chosen[-1]['onset']+chosen[-1]['duration'],presentation='identification-v4',cues=chosen,artifact_annotations=[])
  r['displayed_cues']=[dict(index=c['index'],displayed_at=c['onset']) for c in chosen]
  t=100+np.arange(int((r['ends']-100)*FS))/FS;x=np.tile((3*np.sin(2*np.pi*10*t))[:,None],(1,4))
  for c in chosen:
   if c['active']:x[(t>=c['onset'])&(t<c['onset']+c['duration'])]+=np.sin(2*np.pi*40*t[(t>=c['onset'])&(t<c['onset']+c['duration'])])[:,None]*10
  return r,t,x
 def test_grouped_results_and_trial_level_psd_interval(self):
  r,t,x=self.fixture();out=analyze_artifact(r,t,x,grouping='place')
  self.assertEqual(out['conditions'],['all','bilabial','labiodental'])
  for name,n in [('all',6),('bilabial',3),('labiodental',3)]:
   d=out['by_condition'][name];self.assertEqual(d['waveform'][0]['n'],n)
   self.assertEqual(d['spectra'][0]['action']['trial_n'],n)
   self.assertIsNotNone(d['spectra'][0]['action']['ci95'])
  self.assertEqual(analyze_artifact(r,t,x,grouping='manner')['conditions'],['all','stop','fricative'])
  json.dumps(out,allow_nan=False)
 def test_filter_off_identity_suppression_gap_and_raw_unchanged(self):
  t=np.arange(20*FS)/FS;x=np.tile((np.sin(2*np.pi*10*t)+np.sin(2*np.pi*60*t))[:,None],(1,4));saved=x.copy()
  off,_=filter_recording(t,x,{});np.testing.assert_array_equal(off,x)
  on,_=filter_recording(t,x,{'notch':True});keep=t>=10;before=np.abs(np.fft.rfft(x[keep,0]));after=np.abs(np.fft.rfft(on[keep,0]));f=np.fft.rfftfreq(sum(keep),1/FS)
  self.assertLess(after[np.argmin(abs(f-60))],before[np.argmin(abs(f-60))]*.02)
  self.assertGreater(after[np.argmin(abs(f-10))],before[np.argmin(abs(f-10))]*.95)
  np.testing.assert_array_equal(saved,x)
  x[5*FS,0]=1000;on,_=filter_recording(t,x,{'lowpass':30});self.assertTrue(np.isnan(on[5*FS:6*FS,0]).all())
  with self.assertRaises(ValueError):filter_recording(t,x,{'highpass':40,'lowpass':30})
if __name__=='__main__':unittest.main()
