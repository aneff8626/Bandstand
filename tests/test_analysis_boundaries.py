"""Regressions prompted by independent EEGLAB/Brainstorm validation."""
import csv,io,tempfile,threading,unittest,zipfile
from pathlib import Path
from unittest.mock import patch
import numpy as np
from scipy.signal import periodogram
from analysis import FS,CHANNELS,ERP_THRESHOLDS,spectrum,bandpower,band_weights
from engine import Engine
from tf_analysis import summarize_tf
class AnalysisBoundaryTests(unittest.TestCase):
 def test_even_and_odd_psd_match_independent_density(self):
  rng=np.random.default_rng(35)
  for n in [511,512,513]:
   with self.subTest(n=n):
    x=rng.normal(size=(n,4));f,p=spectrum(x)
    rf,rp=periodogram(x,FS,window=np.hanning(n),detrend='constant',axis=0,scaling='density')
    np.testing.assert_allclose(f,rf);np.testing.assert_allclose(p,rp,rtol=1e-12,atol=1e-15)
    energy=np.sum(((x-x.mean(0))*np.hanning(n)[:,None])**2,axis=0)/np.sum(np.hanning(n)**2)
    np.testing.assert_allclose(p.sum(0)*FS/n,energy,rtol=1e-12)
 def make_epoch(self,onset,truncate=False):
  e=Engine.__new__(Engine);t=np.arange(-128,300)/FS
  if truncate:t=t[t<=onset+.8]
  x=np.tile((6*np.sin(2*np.pi*9*t)+3*t)[:,None],(1,4))
  e.session=dict(id='audit',mode='erp',protocol='oddball',channels=CHANNELS,conditions=['Standard','Target'],thresholds=ERP_THRESHOLDS,window=[.3,.5],metric='amplitude',polarity='positive')
  e.pending=[dict(index=0,condition_index=0,condition='Standard',onset=onset)]
  e.times=list(t);e.raw=x;e.filtered=x.copy();e.spectral=x.copy();e.events=[];e.trials=[];e.revision=0
  with tempfile.TemporaryDirectory() as tmp,patch('engine.DATA_ROOT',Path(tmp)):
   (Path(tmp)/'audit').mkdir();e.process_pending(force=True)
  return e.trials[0],t,x
 def test_erp_interpolates_actual_endpoints_aligned_and_between_samples(self):
  for onset in [0.,.37/FS]:
   with self.subTest(onset=onset):
    tr,t,x=self.make_epoch(onset);grid=np.asarray(tr['times']);relative=t-onset
    baseline=x[(relative>=-.2)&(relative<0),0].mean()
    expected=np.interp(grid,relative,x[:,0])-baseline
    self.assertTrue(tr['accepted']);np.testing.assert_allclose(tr['wave'],expected,atol=1e-12)
    for ch in CHANNELS:np.testing.assert_allclose(tr['channel_trials'][ch]['wave'],expected,atol=1e-12)
    self.assertNotAlmostEqual(tr['wave'][-1],tr['wave'][-2])
 def test_truncated_erp_is_rejected_instead_of_extrapolated(self):
  tr,_,_=self.make_epoch(0.,truncate=True)
  self.assertFalse(tr['accepted']);self.assertIn('incomplete epoch / data loss',tr['reasons'])
  self.assertTrue(all(not v['accepted'] for v in tr['channel_trials'].values()))
 def test_band_edges_and_point_selection(self):
  f=np.arange(2,40.01,.5);w=band_weights(f,[8,13]);self.assertEqual(w.sum(),5);self.assertEqual(w[np.where(f==8)[0][0]],.25)
  self.assertAlmostEqual(band_weights(f,[8.12,12.84]).sum(),4.72)
  self.assertEqual(band_weights(f,[10,10]).sum(),.5)
  self.assertEqual(np.count_nonzero(band_weights(f,[10,10])),1)
 def test_live_spectral_results_and_export_share_band_integral(self):
  x=np.random.default_rng(26).normal(size=(512,4));f,p=spectrum(x);sel=(f>=2)&(f<=40)
  for band in [[8,13],[8.12,12.84],[10,10]]:
   tr=dict(index=0,condition_index=0,condition='Open',accepted=True,feature=None,reasons=[],spectral_channels={})
   for c,ch in enumerate(CHANNELS):
    power=p[sel,c].tolist();tr['spectral_channels'][ch]=dict(accepted=True,clean_seconds=4,psd=power,reasons=[],windows=[dict(start=0,end=2,power=power,reasons=[]),dict(start=2,end=4,power=power,reasons=[])])
   session=dict(id='audit',running=False,mode='tf',conditions=['Open','Closed']);result=summarize_tf([tr],session,band);expected=10*np.log10(bandpower(x,band))
   for c,ch in enumerate(CHANNELS):self.assertAlmostEqual(result['channels'][ch]['groups'][0]['mean'],expected[c],places=12)
   e=Engine.__new__(Engine);e.session=session;e.trials=[tr];e.events=[];e.lock=threading.RLock();e.readonly_saved=True;e.analysis=lambda:result
   with tempfile.TemporaryDirectory() as tmp,patch('engine.DATA_ROOT',Path(tmp)):
    (Path(tmp)/'audit').mkdir();data,_,_=e.export('processed')
   z=zipfile.ZipFile(io.BytesIO(data));rows=list(csv.DictReader(io.StringIO(z.read('channel-bandpower.csv').decode())))
   for c,row in enumerate(rows):self.assertAlmostEqual(float(row['power_dB']),expected[c],places=12)
