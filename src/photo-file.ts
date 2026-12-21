import { tr } from './domain/i18n.ts';

export async function imageFile(file:File) {
  if(file.size>12*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error(tr('Выбери JPEG, PNG или WebP до 12 МБ'));
  const im=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    let scale=Math.min(1,960/Math.max(im.width,im.height));
    for(let i=0;i<4;i++){
      canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));
      const c=canvas.getContext('2d')!;
      c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(im,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/jpeg',.72);
      if(url.length<190000)return url;
      scale*=.72;
    }
    throw Error(tr('Фото слишком велико'));
  } finally {im.close();}
}
