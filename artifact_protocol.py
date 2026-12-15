"""Versioned identification cues. Articulation tags refer ONLY to the initial sound.

Broad General American English pronunciations; labels are descriptive, not a
balanced phonetics experiment. Letter names A/E begin with vowels.
"""
SPEECH = [
 ('1','one','labial-velar','approximant'),('2','two','alveolar','stop'),
 ('3','three','dental','fricative'),('4','four','labiodental','fricative'),('5','five','labiodental','fricative'),
 ('A','A','vowel','vowel'),('B','B','bilabial','stop'),('C','C','alveolar','fricative'),
 ('D','D','alveolar','stop'),('E','E','vowel','vowel'),
 ('pop','pop','bilabial','stop'),('sun','sun','alveolar','fricative'),
 ('moon','moon','bilabial','nasal'),('fish','fish','labiodental','fricative'),('chew','chew','postalveolar','affricate'),
 ('paper','paper','bilabial','stop'),('turtle','turtle','alveolar','stop'),
 ('cookie','cookie','velar','stop'),('lemon','lemon','alveolar','lateral approximant'),('zebra','zebra','alveolar','fricative')]
SPEECH_ITEMS = {f'speech_{i}':dict(label=v[0],spoken=v[1],place=v[2],manner=v[3],syllables=2 if i>=15 else 1) for i,v in enumerate(SPEECH)}

def identification_plan(action,onset,directions,label_for,visual_speech=False):
    rows=[];cursor=onset
    def add(label,duration,condition,active=False,transition=False,**extra):
        nonlocal cursor
        rows.append(dict(index=len(rows),onset=cursor,duration=duration,label=label,action=condition,
                         active=active,transition=transition,**extra));cursor+=duration
    conditions=list(SPEECH_ITEMS) if action=='talking' else ['smile_teeth','smile_closed'] if action=='smile' else directions.get(action,[action])
    for repetition in range(3 if len(conditions)>1 else 5):
        for condition in conditions:
            meta=dict(repetition=repetition+1)
            if condition in SPEECH_ITEMS:
                item=SPEECH_ITEMS[condition]
                if not visual_speech:add('Listen: '+item['label'],2,condition,spoken=item['spoken'],phase='listen',**meta)
                duration=(1 if item['syllables']==2 else .75) if visual_speech else (2 if item['syllables']==2 else 1.5)
                add(item['label'],duration,condition,True,True,phase='read' if visual_speech else 'repeat',**meta)
                add('Rest',1 if visual_speech else 1.5,condition,False,True,**meta)
            elif action=='blink':
                add('Blink',.15,condition,True,True,impulse=True,**meta)
                add('Rest',1.85,condition,False,False,**meta)
            else:
                label={'smile_teeth':'Smile · teeth','smile_closed':'Smile · no teeth'}.get(condition,label_for(condition))
                hold=2.5 if condition.startswith('tongue_out') else 2
                add(label,hold,condition,True,True,**meta)
                add('Center' if condition.startswith(('look_','head_')) else 'Relax',1.5,condition,False,True,**meta)
    return rows
