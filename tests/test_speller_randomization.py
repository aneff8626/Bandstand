import unittest
import numpy as np
from point_statistics import saved_voltage_statistics
from speller_randomization import assignments


class ScheduleTest(unittest.TestCase):
    def setUp(self):
        self.session = dict(mode='erp', protocol='speller', channels=['AF7'],
                            conditions=['Unattended', 'Attended'])
        self.rows = []
        for i in range(12):
            hit = int(i in (0,6))
            self.rows.append(dict(index=i, times=[0,.3,.5], condition_index=hit,
                speller=dict(phase='calibration',group=0,line=i,target=0),
                channel_trials={'AF7':dict(accepted=True,wave=[0,hit,2*hit])}))

    def report(self, **options):
        params = dict(test='schedule', **options)
        return saved_voltage_statistics(self.rows,self.session,params.get)['channels']['AF7']

    def test_known_null_and_paired_supplement(self):
        row = self.report()
        self.assertEqual(row['n'],[10,2])
        self.assertFalse(row['paired']['stats']['ready'])
        self.assertEqual(row['stats']['difference'],1.5)
        # One of 6 x 6 possible target assignments matches both large values.
        self.assertAlmostEqual(row['stats']['p'],1/36,delta=.002)
        self.assertEqual(row['none'],[1,2])
        self.assertEqual(row['bh'],[1,2])
        self.assertEqual(row['stats'],self.report(scan='0',first=1,second=0)['stats'])
        self.assertEqual(self.report(low=0,high=0)['stats']['p'],1)

    def test_condition_on_usable_count(self):
        idx = assignments(((0,1),(2,3,4,5)),1,30000)
        # Of 36 assignments, 4 hit only the first group, 16 only the second.
        self.assertAlmostEqual(float((idx<2).mean()),.2,delta=.01)
        self.assertFalse(idx.flags.writeable)

    def test_incomplete_cycle_and_excluded_epochs(self):
        self.rows=self.rows[:8]
        self.rows[6]['channel_trials']['AF7']['accepted']=False
        row=self.report()
        self.assertEqual(row['n'],[6,1])
        self.assertAlmostEqual(row['stats']['p'],1/6,delta=.005)

    def test_malformed_schedule_abstains(self):
        self.rows[2]['speller']['line']=1
        row=self.report()
        self.assertFalse(row['stats']['ready'])
        self.assertEqual(row['tested'],0)
        self.assertEqual(row['paired']['n'],[1,1])
