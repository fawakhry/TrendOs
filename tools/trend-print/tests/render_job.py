import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image, ImageDraw
base=Path(__file__).resolve().parents[1]
script=base/"render/render_job.py"

def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(m,source,review):
    f=source/"request.json";f.write_text(json.dumps(m,ensure_ascii=False),"utf8")
    proc=subprocess.run([sys.executable,str(script),str(f),"--source-root",str(source),"--review-root",str(review)],capture_output=True,text=True)
    return proc,json.loads(proc.stdout)

def image(path,size,color):
    im=Image.new("RGB",size,color);d=ImageDraw.Draw(im)
    w,h=size;d.rectangle((w*.1,h*.1,w*.9,h*.9),outline="#eeeeee",width=max(1,w//80));d.ellipse((w*.25,h*.25,w*.75,h*.75),fill="#e2c897")
    im.save(path)

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);source=root/"source";source.mkdir();review=root/"review"
    p=source/"original.png";image(p,(1600,1600),"#315c7c")
    second=source/"original2.png";image(second,(1600,1600),"#99525c")
    assets=[{"file":p.name,"sha256":digest(p),"role":"print","message_id":"synthetic-1"},
        {"file":second.name,"sha256":digest(second),"role":"print","message_id":"synthetic-2"}]
    base_manifest={"tenant":"DEMO","item":"MUG001","version":1,"product":"mug","size_cm":[20,9],"caption":"عينة تصميم تجريبية","caption_verified":True,"layout_verified":True,"assets":assets}
    proc,m=run(base_manifest,source,review);assert proc.returncode==0,(proc.stdout,proc.stderr)
    path=review/"Review/DEMO/MUG001/v1";print_file=path/"print.png";proof=path/"proof.jpg"
    with Image.open(print_file) as im:
        assert im.size==(2362,1063)
        assert abs(im.info["dpi"][0]-300)<.2
    with Image.open(proof) as im:
        assert max(im.size)<=1200
    assert digest(print_file)==m["print_sha256"] and digest(proof)==m["proof_sha256"]
    assert m["approval"] is None
    assert [digest(p),digest(second)]==m["source_sha256"]
    assert not (review/"Ready").exists()
    proc,_=run(base_manifest,source,review);assert proc.returncode==2 # no overwrite
    for change in [
      {"version":2,"layout_verified":False},
      {"version":2,"caption_verified":False},
      {"version":2,"caption":"بدون تغيير ملامح"},
      {"version":2,"assets":[{**assets[0],"role":"reference"}]},
      {"version":2,"assets":[{**assets[0],"sha256":"0"*64}]},
      {"version":2,"product":"DTF"},
    ]:
        proc,result=run({**base_manifest,**change},source,review)
        assert proc.returncode==2 and result["state"]=="HOLD",(proc.stdout,proc.stderr)
    low=source/"low.png";image(low,(100,100),"#000000")
    proc,result=run({**base_manifest,"version":2,"assets":[{"file":"low.png","sha256":digest(low),"role":"print","message_id":"low"}]},source,review)
    assert proc.returncode==2 and "DPI" in result["reason"]
    print("PASS actual 20×9 print at 2362×1063 / 300 DPI; Arabic proof; source integrity, low-resolution Hold, reference exclusion and no Ready before approval")
