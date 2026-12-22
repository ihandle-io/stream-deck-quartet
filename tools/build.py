"""Build the two releases from a single set of sources. Python 3.9+."""
import argparse,copy,io,json,os,shutil,subprocess,tempfile,uuid,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PLUGINS=ROOT/'plugins'
NAMES=['meridian','afterglow','atlas','prism']
MER='com.danieltostes.meridian'
PAGE='com.elgato.streamdeck.page.goto'
MAC_ONLY={'media-mac-player','MacChat','Meridian Calendar.app','volume.cjs','volume.py','wave.cjs','mac-desktop.cjs','cal-source.cjs','fps.py','metrics.py','mac_sensors.py','Proof','Synth','Stage'}
EXECUTABLES={'media-mac-player','MacChat','Events','Proof','Synth','Stage'}
def as_json(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
def archive(files):
    buffer=io.BytesIO()
    with zipfile.ZipFile(buffer,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for name,value in sorted(files.items()):
            zi=zipfile.ZipInfo(name,(2026,1,1,0,0,0))
            zi.create_system=3
            zi.external_attr=(0o100755 if Path(name).name in EXECUTABLES else 0o100644)<<16
            z.writestr(zi,value,zipfile.ZIP_DEFLATED,compresslevel=7)
    return buffer.getvalue()
def extract(path):
    with zipfile.ZipFile(path) as a:
        assert not a.testzip() and len(a.namelist())==len(set(a.namelist()))
        return {n:a.read(n) for n in a.namelist() if not n.endswith('/')}
def metadata(meta,win):
    if win:meta.update(OSType='Windows',OSVersion='10.0.22621')
    return meta
def profile_meta(folder):
    n=next(n for n in folder if n.startswith('Profiles/') and n.endswith('.sdProfile/manifest.json'))
    return n[:-len('manifest.json')],json.loads(folder[n])
def profile(win,definitions):
    # The source templates contain placeholder Switch Profile targets.
    # Combine pages and use built-in page actions with one-based indexes.
    inputs=[extract(ROOT/'profiles'/(f+'.streamDeckProfile')) for f in ['Meridian-Mac','Afterglow','Atlas','Prism']]
    template=inputs[0]
    prefix,meta=profile_meta(template)
    ident=lambda key:str(uuid.uuid5(uuid.NAMESPACE_URL,'com.danieltostes.quartet/'+str(win)+'/'+key))
    top='Profiles/'+ident('profile').upper()+'.sdProfile/'
    result={'Resources/manifest.json':template['Resources/manifest.json']}
    pkg=metadata(json.loads(template['package.json']),win)
    meta['Name']='Quartet · '+('Windows' if win else 'Mac')
    meta['Device']['UUID']=ident('device')
    blank=meta['Pages']['Default']
    meta['Pages']['Default']=ident('default')
    blank_in=prefix+'Profiles/'+blank.upper()+'/manifest.json'
    result[top+'Profiles/'+ident('default').upper()+'/manifest.json']=template[blank_in]
    pages=[]
    for files in inputs:
        base,d=profile_meta(files)
        for page in d['Pages']['Pages']:
            src=base+'Profiles/'+page.upper()+'/'
            content=json.loads(files[src+'manifest.json'])
            pages.append((src,files,content))
    assert [p['Name'] for _,_,p in pages]==['Meridian','Codex','Afterglow','Atlas','Prism']
    page_ids=[ident(p['Name']) for _,_,p in pages]
    meta['Pages'].update(Current=page_ids[0],Pages=page_ids)
    result[top+'manifest.json']=as_json(meta)
    required=set()
    for i,(src,files,content) in enumerate(pages,1):
        output=top+'Profiles/'+page_ids[i-1].upper()+'/'
        for name,b in files.items():
            if name.startswith(src) and not name.endswith('manifest.json'):result[output+name[len(src):]]=b
        for controller in content['Controllers']:
            for pos,item in controller['Actions'].items():
                item['ActionID']=ident(str(i)+'/'+controller['Type']+'/'+pos)
                item.pop('GenerationID',None)
                if item['UUID']=='com.elgato.streamdeck.profile.rotate':
                    assert pos=='8,3'
                    item.update(UUID=PAGE,Name='Go to Page',Settings={'PageIndex':{1:3,3:4,4:5,5:1}[i]},
                        Plugin={'Name':'Pages','UUID':'com.elgato.streamdeck.page','Version':'1.0'})
                if win and item['UUID'] in ['com.elgato.streamdeck.system.openapp','com.elgato.streamdeck.system.hotkey','com.elgato.openai-codex.new-task','com.elgato.openai-codex.dictate','com.elgato.openai-codex.interrupt']:
                    id={(1,'3,3'):'gpt',(1,'7,3'):'desk',(2,'0,3'):'chat',(2,'1,3'):'dictate',(2,'3,3'):'stop'}[i,pos]
                    item.update(UUID=MER+'.'+id,Settings={},Plugin={'Name':'Meridian','UUID':MER,'Version':definitions[MER]['Version']})
                    item.pop('StateImages',None)
                    for state in item['States']:state.pop('Image',None)
                plugin=item['Plugin']['UUID']
                if plugin in definitions:
                    defn=definitions[plugin]
                    action=next(a for a in defn['Actions'] if a['UUID']==item['UUID'])
                    assert controller['Type'] in action['Controllers']
                    item['Name']=action['Name']
                    item['Plugin']['Version']=defn['Version']
                required.add(plugin)
        result[output+'manifest.json']=as_json(content)
    pkg['RequiredPlugins']=sorted(required)
    result['package.json']=as_json(pkg)
    check(result,win)
    return archive(result)
def check(result,win):
    base,meta=profile_meta(result)
    ids=meta['Pages']['Pages']
    assert len(set(ids))==5 and meta['Pages']['Current']==ids[0]
    seen=set()
    for i,id in enumerate(ids,1):
        d=base+'Profiles/'+id.upper()+'/'
        raw=result[d+'manifest.json']
        if win:
            for word in [b'com.elgato.openai-codex',b'/Applications/',b'.app/',b'com.apple.',b'com.elgato.streamdeck.system.hotkey']:assert word not in raw,word
        data=json.loads(raw)
        assert len(data['Controllers'])==2
        for c in data['Controllers']:
            iskeys=c['Type']=='Keypad'
            assert len(c['Actions'])==(36 if iskeys else 6)
            for pos,item in c['Actions'].items():
                assert item['ActionID'] not in seen
                seen.add(item['ActionID'])
                for s in item['States']:
                    if s.get('Image'):assert d+s['Image'] in result,d+s['Image']
                assert item['UUID']!='com.elgato.streamdeck.profile.rotate'
                if item['UUID']==PAGE:
                    assert item['Settings']['PageIndex']=={(1,'8,3'):3,(3,'8,3'):4,(4,'8,3'):5,(5,'8,3'):1,(1,'4,3'):2,(2,'4,3'):1}[i,pos]
            if iskeys:
                assert c['Actions']['4,3' if i==2 else '8,3']['UUID']==PAGE
    assert len(seen)==210
def stage(src,folder,win):
    out=folder/src.name
    for f in sorted(src.rglob('*')):
        rel=f.relative_to(src)
        if not f.is_file() or any(q.startswith('.') for q in rel.parts):continue
        if win and rel.parts[0] in MAC_ONLY:continue
        if not win and (rel.parts[0].startswith(('win-','media-win-')) or rel.parts[0]=='windows'):continue
        file=out/rel
        file.parent.mkdir(parents=True,exist_ok=True)
        if f.suffix=='.streamDeckProfile':
            nested=extract(f)
            nested['package.json']=as_json(metadata(json.loads(nested['package.json']),win))
            file.write_bytes(archive(nested))
        else:shutil.copy2(f,file)
    if src.name==MER+'.sdPlugin':
        mac=out/'media-mac-player'
        pc=out/'media-win-player.exe'
        assert mac.exists()==(not win) and pc.exists()==win
    target=out/'manifest.json'
    m=json.loads(target.read_text(encoding='utf8'))
    m['OS']=[s for s in m['OS'] if s['Platform']==('windows' if win else 'mac')]
    assert len(m['OS'])==1
    if not win:
        m['Actions']=[a for a in m['Actions'] if a['UUID'] not in [MER+'.'+s for s in ('gpt','desk','chat','dictate','stop')]]
    elif m['UUID']==MER:
        for a in m['Actions']:
            for key in ['Name','Tooltip']:
                s=a.get(key,'')
                for old,new in [('Activity Monitor','Task Manager'),('Apple Calendar','the calendar'),('Apple Notes','Notepad'),('macOS Focus','Do Not Disturb'),('your Mac','your PC'),('Mac ','PC '),('All audio','Active app'),('Toggle Do Not Disturb using the Meridian Focus shortcut.','Toggle Do Not Disturb or open notification settings.'),('Wave Link Personal Mix','Windows audio sessions')]:
                    s=s.replace(old,new)
                if s:a[key]=s
        assert all((out/f).is_file() for f in ['media-win-player.exe','win-desktop.exe','win-audio.exe','win-metrics.exe','win-calendar.cjs','windows/Watch-MeridianFps.exe'])
    target.write_text(json.dumps(m,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    return out,m
def build(win,dest,cli=None):
    target=dest/('Windows' if win else 'Mac')
    target.mkdir(parents=True,exist_ok=True)
    definitions={}
    with tempfile.TemporaryDirectory() as scratch:
        for name in NAMES:
            root,m=stage(PLUGINS/('com.danieltostes.'+name+'.sdPlugin'),Path(scratch),win)
            definitions[m['UUID']]=m
            if cli:subprocess.run([cli,'validate',str(root),'--no-update-check'],check=True)
            data={p.relative_to(root.parent).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file()}
            path=target/(m['UUID']+'.streamDeckPlugin')
            path.write_bytes(archive(data))
            assert extract(path)==data
            print(target.name,name,len(data),'files')
    final=target/'Quartet.streamDeckProfile'
    final.write_bytes(profile(win,definitions))
    check(extract(final),win)
    if not win:shutil.copy2(ROOT/'native/mac/Meridian Focus.shortcut',target)
    shutil.copy2(ROOT/'docs'/(target.name+'.txt'),target/'START HERE.txt')
    notes=target/'Guides'
    notes.mkdir(exist_ok=True)
    for doc in ('settings.md','markets.md','media.md','THIRD-PARTY.md','audio-metrics.md','calendar-windows.md','creative-windows.md','windows-controls.md'):
        shutil.copy2(ROOT/'docs'/doc,notes/doc)
    for doc in ('PRIVACY.md','LICENSE'):
        shutil.copy2(ROOT/doc,target/doc)
    if win:
        shutil.copy2(ROOT/'docs/Windows-Home.png',target/'Example.png')
        shutil.copy2(PLUGINS/(MER+'.sdPlugin')/'windows/Watch-MeridianFps.exe',target/'Watch-MeridianFps.exe')
        market=target/'Market Updates'
        market.mkdir(exist_ok=True)
        for name in ('Setup-MarketUpdates.ps1','update-markets.cjs','launch-market-updates.vbs'):
            shutil.copy2(ROOT/'tools/market-updates'/name,market/name)
    print(target.name,'validated 5 pages, 210 positions and navigation')
if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--platform',choices=['windows','mac','both'],default='both')
    args.add_argument('--out',type=Path,default=ROOT/'dist')
    args.add_argument('--cli',help='Path to the Elgato Stream Deck CLI to validate every platform manifest')
    opts=args.parse_args()
    for windows in [True,False]:
        if opts.platform in ['both','windows' if windows else 'mac']:build(windows,opts.out,opts.cli)
