"""Bounded, incremental display replies. Full-precision analysis stays server-side."""
import base64, re
from functools import lru_cache
from pathlib import Path
import numpy as np
from artifact_explorer import explore_artifact, _artifact_inputs
from artifact_display import settings
from artifact_time_frequency import trial_power, pack_ersp

@lru_cache(maxsize=3)
def _analysis(root, identifier, stamps, grouping, filters, selection, stage):
    return explore_artifact(root, identifier, grouping=grouping, filters=dict(filters),
                            stage=stage, selection=selection, trial_index=0)

@lru_cache(maxsize=16)
def _trial_maps(root, identifier, stamps, filters, cue, eligible, centers):
    p=Path(root)/identifier
    _,t,_,x,_=_artifact_inputs(str(p.with_suffix('.json').resolve()),str(p.with_suffix('.npz').resolve()),*stamps,filters)
    return [pack_ersp([trial_power(t,x[:,ch],cue,centers=np.asarray(centers))],centers=np.asarray(centers)) for ch in range(4)]

def encode_arrays(value):
    if isinstance(value,list):
        if len(value)>=16 and all(v is None or isinstance(v,(int,float,np.number)) for v in value):
            return {'$f32':base64.b64encode(np.asarray(value,dtype='<f4').tobytes()).decode('ascii')}
        return [encode_arrays(v) for v in value]
    if isinstance(value,dict):return {k:encode_arrays(v) for k,v in value.items()}
    return value

def artifact_result(root, body):
    if not body.get('compact'):
        return explore_artifact(root,body.get('id'),grouping=body.get('grouping','condition'),filters=body.get('filters'),stage=body.get('stage','full'),selection=body.get('selection'),trial_index=body.get('trial_index'))
    identifier=body.get('id');stage=body.get('stage','waveform')
    if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identifier):raise ValueError('Invalid recording ID')
    if stage not in ('waveform','power','full','trial','statistics'):raise ValueError('Unknown analysis stage')
    p=Path(root)/identifier
    files=[p.with_suffix(s) for s in ('.json','.npz')]
    if any(f.is_symlink() for f in files):raise ValueError('Invalid recording path')
    stamps=tuple((f.stat().st_mtime_ns,f.stat().st_size) for f in files)
    filters=tuple(sorted(settings(body.get('filters')).items()))
    grouping=body.get('grouping','condition');selection=body.get('selection') or 'all'
    if stage=='statistics':
        from point_statistics import voltage_statistics
        source=_analysis(str(Path(root).resolve()),identifier,stamps,grouping,filters,selection,'waveform')
        if 'by_condition' in source:
            source=source['by_condition'].get(selection)
            if source is None:raise ValueError('Select a recorded movement.')
        sequence=source['has_return']
        waves=source['timeline_waveform' if sequence else 'waveform']
        axis=source['timeline_times' if sequence else 'times']
        layout={ch:[[r['values'] for r in wave['trials']]] for ch,wave in zip(source['channels'],waves)}
        return voltage_statistics(axis,layout,['Cue response','Pre-cue mean'],body.get('low',.1),body.get('high',.4),
                                  paired=True,baseline=True,scan=bool(body.get('scan',True)))
    # Trial navigation reuses power results and computes only that trial's TF map.
    source=_analysis(str(Path(root).resolve()),identifier,stamps,grouping,filters,selection,'power' if stage=='trial' else stage)
    trial=max(0,int(body.get('trial_index') or 0))
    def compact(data):
        if 'by_condition' in data:
            return {**{k:v for k,v in data.items() if k!='by_condition' and not(stage=='trial' and k=='analysis_stage')},'by_condition':{k:compact(v) for k,v in data['by_condition'].items()}}
        if stage=='waveform':
            out={k:v for k,v in data.items() if k not in ('return_ersp','ersp','spectra','examples')}
            # The displayed sequence already contains the return cue. Do not ship
            # duplicate short action/return/quiet arrays that are not displayed.
            out['display_limits']=[1.08*max(10,max((abs(v) for e in data['examples'] for v in e['values'][ch] if v is not None),default=0)) for ch in range(4)]
            if data['has_return']:
                for k in ('waveform','return_waveform','quiet_waveform'):out.pop(k,None)
            else:out.pop('timeline_waveform',None)
        elif stage=='power':out={k:data[k] for k in ('analysis_stage','spectra','frequencies','psd_segment_seconds')}
        elif stage=='full':out={k:data[k] for k in ('analysis_stage','ersp','ersp_times','ersp_frequencies')}
        else:out={}
        examples=[]
        for i,e in enumerate(data['examples']):
            if stage=='waveform':
                row={k:v for k,v in e.items() if k not in ('values','times','ersp','return_ersp','spectra')}
                if i==trial:row.update(values=e['values'],times=e['times'])
            elif stage=='power':row={'spectra':e['spectra']} if i==trial else {}
            elif stage=='full':
                row={'ersp':e['ersp'] or _trial_maps(str(Path(root).resolve()),identifier,stamps,filters,e['cue_time'],e['cue_verified'],tuple(data['ersp_times']))} if i==trial else {}
            else:
                row={k:v for k,v in e.items() if k not in ('ersp','return_ersp')} if i==trial else {}
                if i==trial:
                    row['ersp']=_trial_maps(str(Path(root).resolve()),identifier,stamps,filters,e['cue_time'],e['cue_verified'],tuple(data['ersp_times']))
            examples.append(row)
        out['examples']=examples
        return out
    return encode_arrays(compact(source))
