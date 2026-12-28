#!/usr/bin/env python3
"""Offline proof/print renderer for simple approved mug and collage layouts.
No WhatsApp, OpenAI, print driver, printer spool, or machine interface.
Input manifest must be produced by a trusted local adapter after asset roles are resolved.
"""
import argparse, hashlib, io, json, math, os, re, tempfile, shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, features
from fontTools.ttLib import TTFont
DPI=300
SIZES={"mug": {(20,9),(21,9)}, "collage": {(20,30),(30,40),(40,50),(50,60),(50,70),(60,90),(15,21)}}
ID=re.compile(r"^[A-Za-z0-9_-]{1,64}$")
FONT="/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf"
FALLBACK_FONT="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
Image.MAX_IMAGE_PIXELS=50_000_000

class Hold(ValueError):
    pass

def sha(data): return hashlib.sha256(data).hexdigest()
def px(cm): return round(cm/2.54*DPI)

def validate_id(x):
    if not isinstance(x,str) or not ID.fullmatch(x): raise Hold("invalid tenant/item ID")
    return x

def read_asset(asset,root):
    if asset.get("role")!="print" or not isinstance(asset.get("message_id"),str) or not asset["message_id"]:
        raise Hold("unresolved or non-print asset")
    source=root/asset["file"]
    if source.is_symlink(): raise Hold("symlink source rejected")
    path=source.resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file(): raise Hold("source outside trusted root")
    if path.stat().st_size>40*1024*1024: raise Hold("source file too large")
    raw=path.read_bytes()
    if sha(raw)!=asset.get("sha256"): raise Hold("source hash mismatch")
    with Image.open(io.BytesIO(raw)) as opened:
        if opened.format not in {"PNG","JPEG","WEBP"}: raise Hold("unsupported image")
        if opened.width*opened.height>50_000_000: raise Hold("source pixels too large")
        if getattr(opened,"n_frames",1)!=1: raise Hold("animated image needs review")
        if opened.mode not in {"RGB","RGBA","L"}: raise Hold("source color mode needs review")
        # Embedded non-sRGB profiles need a color-managed production workflow.
        if opened.info.get("icc_profile"): raise Hold("embedded color profile requires review")
        im=ImageOps.exif_transpose(opened).convert("RGBA")
    return im

def placed(canvas, image, rect):
    x,y,w,h=rect; fitted=ImageOps.contain(image,(w,h),Image.Resampling.LANCZOS)
    effective=min(image.width/fitted.width,image.height/fitted.height)*DPI
    if effective<250: raise Hold("original image below 250 effective DPI")
    dst=(x+(w-fitted.width)//2,y+(h-fitted.height)//2)
    canvas.paste(fitted,dst,fitted)
    return round(effective)

def select_font(text,preferred):
    for candidate in (preferred,FALLBACK_FONT):
        try:
            with TTFont(candidate) as f: cmap=f.getBestCmap()
            if all(c in "\n\r" or ord(c) in cmap for c in text): return candidate
        except (OSError,KeyError): pass
    raise Hold("font does not support every caption character")

def write_caption(canvas,text,rect,font_path):
    if not text: return
    if not features.check("raqm"): raise Hold("Arabic shaping unavailable")
    if any(ord(c)>0xffff for c in text): raise Hold("emoji/font coverage needs review")
    x,y,w,h=rect
    lines=text.splitlines()
    if not lines or len(lines)>3 or len(text)>140: raise Hold("caption layout needs review")
    font_path=select_font(text,font_path)
    draw=ImageDraw.Draw(canvas)
    direction="rtl" if any("\u0600"<=c<="\u06ff" for c in text) else "ltr"
    for size in range(max(12,min(h//(len(lines)+1),w//4)),11,-2):
        font=ImageFont.truetype(str(font_path),size,layout_engine=ImageFont.Layout.RAQM)
        boxes=[draw.textbbox((0,0),line,font=font,direction=direction) for line in lines]
        heights=[b[3]-b[1] for b in boxes]
        if max(b[2]-b[0] for b in boxes)<w*.92 and sum(heights)+size*.18*(len(lines)-1)<h*.9:
            top=y+(h-sum(heights)-size*.18*(len(lines)-1))/2
            for line,b,lh in zip(lines,boxes,heights):
                draw.text((x+(w-(b[2]-b[0]))/2-b[0],top-b[1]),line,fill="#252525",font=font,direction=direction)
                top+=lh+size*.18
            return
    raise Hold("caption cannot fit")

def render(manifest,source_root,review_root,font_path=FONT):
    tenant=validate_id(manifest.get("tenant")); item=validate_id(manifest.get("item"))
    version=manifest.get("version")
    if not isinstance(version,int) or isinstance(version,bool) or not 1<=version<=9999: raise Hold("invalid version")
    product=manifest.get("product"); size=tuple(manifest.get("size_cm",[]))
    if product not in SIZES or size not in SIZES[product]: raise Hold("unsupported product or dimensions")
    if manifest.get("layout_verified") is not True: raise Hold("layout and asset roles need review")
    text=manifest.get("caption","")
    if not isinstance(text,str) or (text and manifest.get("caption_verified") is not True): raise Hold("caption not verified")
    if re.search(r"بدون تغيير ملامح|خلفية شفاف|علي الجودة|استروك|شيل الخلفية",text): raise Hold("instruction cannot be printed as caption")
    assets=manifest.get("assets",[])
    if not isinstance(assets,list) or not 1<=len(assets)<=9: raise Hold("unsupported image count")
    if len({a.get("message_id") for a in assets})!=len(assets): raise Hold("duplicate source identity")
    images=[read_asset(a,Path(source_root)) for a in assets]
    w,h=map(px,size); canvas=Image.new("RGB",(w,h),"white"); pad=px(.25); effective=[]
    n=len(images)
    if product=="mug":
        if n>2: raise Hold("mug supports one or two images only")
        if n==1 and text:
            effective.append(placed(canvas,images[0],(pad,pad,w//2-2*pad,h-2*pad)))
            write_caption(canvas,text,(w//2+pad,pad,w//2-2*pad,h-2*pad),font_path)
        elif n==2 and text:
            side=round(w*.34)
            effective.append(placed(canvas,images[0],(w-side+pad,pad,side-2*pad,h-2*pad)))
            effective.append(placed(canvas,images[1],(pad,pad,side-2*pad,h-2*pad)))
            write_caption(canvas,text,(side,pad,w-2*side,h-2*pad),font_path)
        else:
            for i,image in enumerate(images):
                cw=w//n; effective.append(placed(canvas,image,(w-(i+1)*cw+pad,pad,cw-2*pad,h-2*pad)))
    else:
        area=round(h*.86) if text else h
        cols=min(n,math.ceil(math.sqrt(n*w/area))); rows=math.ceil(n/cols)
        cw=w//cols;ch=area//rows
        for i,image in enumerate(images):
            x=w-(i%cols+1)*cw+pad;y=(i//cols)*ch+pad
            effective.append(placed(canvas,image,(x,y,cw-2*pad,ch-2*pad)))
        if text: write_caption(canvas,text,(pad,area,w-2*pad,h-area),font_path)
    review_root=Path(review_root).resolve()
    dest=review_root/"Review"/tenant/item/f"v{version}"
    dest.parent.mkdir(parents=True,exist_ok=True)
    if dest.exists(): raise Hold("version already exists; do not overwrite proof")
    stage=Path(tempfile.mkdtemp(prefix=".render-",dir=dest.parent))
    try:
        print_file=stage/"print.png";canvas.save(print_file,dpi=(DPI,DPI))
        proof=canvas.copy();proof.thumbnail((1200,1200),Image.Resampling.LANCZOS)
        # Proof watermark is never written to the full-resolution print file.
        d=ImageDraw.Draw(proof);label="TREND PRINT | PROOF - NOT FOR PRINT"
        font=ImageFont.truetype(str(select_font(label,font_path)),max(14,proof.width//45))
        bw=d.textlength(label,font=font);d.rectangle((0,0,proof.width,font.size+12),fill="#24323a")
        d.text(((proof.width-bw)/2,3),label,font=font,fill="white")
        proof_file=stage/"proof.jpg";proof.save(proof_file,quality=90)
        result={"state":"REVIEW","tenant":tenant,"item":item,"version":version,"size_cm":list(size),
                "pixels":[w,h],"dpi":DPI,"effective_source_dpi":effective,
                "source_message_ids":[a["message_id"] for a in assets],
                "source_sha256":[a["sha256"] for a in assets],
                "print_sha256":sha(print_file.read_bytes()),"proof_sha256":sha(proof_file.read_bytes()),
                "approval":None}
        (stage/"manifest.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),"utf8")
        os.rename(stage,dest)
        return result
    except Exception:
        shutil.rmtree(stage);raise

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("manifest");parser.add_argument("--source-root",required=True);parser.add_argument("--review-root",required=True)
    parser.add_argument("--font",default=FONT)
    args=parser.parse_args()
    try:
        result=render(json.loads(Path(args.manifest).read_text("utf8")),Path(args.source_root),Path(args.review_root),args.font)
        print(json.dumps(result,ensure_ascii=False))
    except Hold as e:
        print(json.dumps({"state":"HOLD","reason":str(e)},ensure_ascii=False));raise SystemExit(2)
