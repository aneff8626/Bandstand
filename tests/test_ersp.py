import unittest
import numpy as np
from ersp import wavelet_power, compute_erp, FREQUENCIES, TIMES
from analysis import CHANNELS, DEFAULT_THRESHOLDS


def fixture():
    rng=np.random.default_rng(24);times=np.arange(0,100,1/256)
    raw=rng.normal(0,1,(len(times),4))+3*np.sin(2*np.pi*10*times)[:,None]
    trials=[]
    for i in range(20):
        onset=3+i*4.5;condition=i%2;relative=times-onset
        if condition:raw[:,1]+=14*np.sin(2*np.pi*10*relative)*np.exp(-((relative-.35)/.16)**2)
        trials.append(dict(index=i,condition_index=condition,onset=onset,channel_trials={c:dict(accepted=c!='AF8') for c in CHANNELS}))
    session=dict(mode='erp',protocol='oddball',conditions=['Standard','Target'],channels=CHANNELS,thresholds=DEFAULT_THRESHOLDS)
    return trials,session,np.column_stack([times,raw])

class ERSPTests(unittest.TestCase):
    def test_frequency_localization_and_edges(self):
        t=np.arange(-2,2,1/256);p=wavelet_power(np.sin(2*np.pi*10*t),t,np.array([0,1.99]))
        self.assertLessEqual(abs(FREQUENCIES[np.nanargmax(p[:,0])]-10),1)
        self.assertTrue(np.isnan(p[:,1]).all())
    def test_known_burst_and_per_electrode_rejection(self):
        trials,s,data=fixture();r=compute_erp(trials,s,data)
        self.assertEqual(r['family_size'],4*39*51)
        self.assertEqual(r['channels']['AF8']['groups'][0]['n'],0)
        a,b=r['channels']['AF7']['groups'];k=list(FREQUENCIES).index(10);j=int(np.argmin(abs(TIMES-.35)))
        self.assertGreater(b['mean'][k][j]-a['mean'][k][j],8)
        self.assertTrue(r['channels']['AF7']['significant'][k][j])
        self.assertFalse(np.any(r['channels']['AF8']['significant']))
    def test_gap_not_interpolated(self):
        t=np.arange(-2,2,1/256);mask=(t<-.05)|(t>.05)
        self.assertTrue(np.isnan(wavelet_power(np.sin(t[mask]),t[mask],[0])).all())
    def test_no_inference_leakage(self):
        trials,s,data=fixture();s['protocol']='speller'
        for t in trials:t['speller']={'phase':'spelling'}
        r=compute_erp(trials,s,data)
        self.assertTrue(all(g['n']==0 for c in r['channels'].values() for g in c['groups']))
    def test_invalid_condition(self):
        trials,s,data=fixture()
        with self.assertRaises(ValueError):compute_erp(trials,s,data,first=1,second=1)
if __name__=='__main__':unittest.main()
