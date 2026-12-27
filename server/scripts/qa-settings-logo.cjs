'use strict';
// Im Testbrowser reproduzierbar ein gültiges, schlecht komprimierbares PNG
// erzeugen. Das Bild ist groß genug, um die blockweise Kodierung zu prüfen.
module.exports=async page=>page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=400;
  const context=canvas.getContext('2d'),image=context.createImageData(400,400);
  let seed=127;
  for(let i=0;i<image.data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    image.data[i]=i%4===3?255:seed>>>24;
  }
  context.putImageData(image,0,0);
  return canvas.toDataURL('image/png').split(',')[1];
});
