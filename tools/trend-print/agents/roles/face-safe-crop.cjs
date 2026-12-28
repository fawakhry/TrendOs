'use strict';
// Geometry-only proposal. No face detector, pixels, rendering, I/O, or
// generative edits. A trusted reviewer must attest all face bounds in the
// orientation-corrected original and bind that metadata to its verified hash.
const HASH=/^[a-f0-9]{64}$/;
const EPS=1e-7;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const positive=n=>finite(n)&&n>0;
const px=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const fail=reason=>({status:'hold',reason});
function planFaceSafeCrop(asset,options={}){
  if(!asset||!HASH.test(asset.sha256||'')||!positive(asset.widthCm)||!positive(asset.heightCm))
    return fail('INVALID_SOURCE_OR_TARGET');
  const g=asset.cropGeometry;
  if(g?.verified!==true||g.sourceSha256!==asset.sha256||g.orientationApplied!==true||
     g.allFacesReviewed!==true||!px(g.widthPx)||!px(g.heightPx))
    return fail('UNVERIFIED_FACE_GEOMETRY');
  if(!Array.isArray(g.faces)||g.faces.length>100)
    return fail('FACE_REVIEW_REQUIRED');
  // Absence of automatic detections is NOT evidence of no faces. A human
  // must confirm there are no faces and no critical subject edges in jeopardy.
  if(g.faces.length===0&&!(g.noFacesConfirmed===true&&g.reviewedByHuman===true&&g.criticalSubjectEdgesClear===true))
    return fail('FACE_REVIEW_REQUIRED');
  const W=g.widthPx,H=g.heightPx,TW=asset.widthCm,TH=asset.heightCm;
  const pad=options.marginFraction??0.1,fallback=options.fallback??'hold';
  if(!finite(pad)||pad<0.05||pad>0.5||!['hold','source_blur'].includes(fallback))
    return fail('INVALID_FACE_SAFE_POLICY');
  let minX=W,minY=H,maxX=0,maxY=0;
  for(const f of g.faces){
    if(!f||!finite(f.x)||!finite(f.y)||!positive(f.width)||!positive(f.height)||
       f.x<0||f.y<0||f.x+f.width>W+EPS||f.y+f.height>H+EPS)
      return fail('INVALID_FACE_BOUNDS');
    // Protect all available source pixels in each face plus the configured
    // safety margin. If a face already touches an original edge, do not invent
    // missing pixels; protect its entire available original margin.
    minX=Math.min(minX,Math.max(0,f.x-pad*f.width));
    minY=Math.min(minY,Math.max(0,f.y-pad*f.height));
    maxX=Math.max(maxX,Math.min(W,f.x+f.width*(1+pad)));
    maxY=Math.max(maxY,Math.min(H,f.y+f.height*(1+pad)));
  }
  const targetAspect=TW/TH;
  if(!positive(targetAspect))return fail('INVALID_TARGET_ASPECT');
  const cropW=Math.min(W,H*targetAspect),cropH=Math.min(H,W/targetAspect);
  if(!positive(cropW)||!positive(cropH))return fail('INVALID_TARGET_ASPECT');
  // Within the face-safe legal origin interval, choose the origin closest to
  // the centered cover crop. Because the crop size is fixed, independent clamp
  // solves the Euclidean nearest-center objective on the legal rectangle.
  const loX=Math.max(0,maxX-cropW),hiX=Math.min(W-cropW,minX);
  const loY=Math.max(0,maxY-cropH),hiY=Math.min(H-cropH,minY);
  const invariant={sourceSha256:asset.sha256,targetCm:{width:TW,height:TH},
    sourcePx:{width:W,height:H},faceMarginFraction:pad,
    preserveAspectRatio:true,preserveOriginal:true,noGenerativeEdits:true,
    rendererMustHonorSubpixelCrop:true,requiresVisualQC:true};
  if(loX<=hiX+EPS&&loY<=hiY+EPS){
    const x=clamp((W-cropW)/2,loX,Math.max(loX,hiX));
    const y=clamp((H-cropH)/2,loY,Math.max(loY,hiY));
    return {status:'ok',mode:'face_safe_cover',...invariant,cropSourcePx:{x,y,width:cropW,height:cropH},foregroundIntact:false};
  }
  if(fallback!=='source_blur')return fail('FACE_SAFE_COVER_IMPOSSIBLE');
  // Keep the *entire* original foreground with uniform containment. An
  // independently verified renderer can create a nonwhite blurred background
  // using this same original only; this planner neither samples nor edits it.
  const scale=Math.min(TW/W,TH/H),width=W*scale,height=H*scale;
  if(!positive(scale)||!positive(width)||!positive(height))return fail('INVALID_TARGET_ASPECT');
  return {status:'ok',mode:'intact_foreground_source_blur',...invariant,
    cropSourcePx:{x:0,y:0,width:W,height:H},foregroundIntact:true,
    foregroundTargetCm:{x:(TW-width)/2,y:(TH-height)/2,width,height},
    background:{method:'source_derived_blur',sourceSha256:asset.sha256,fillTarget:true,nonwhiteRequired:true,
      noNewContent:true,foregroundUnmodified:true,requiresRendererAndVisualVerification:true}};
}
module.exports={planFaceSafeCrop};
