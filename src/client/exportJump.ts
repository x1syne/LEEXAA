export async function exportJump(file:File,start:number,end:number,progress:(value:number)=>void){
  const {Input,BlobSource,ALL_FORMATS,Output,Mp4OutputFormat,BufferTarget,Conversion}=await import('mediabunny');
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
  try {
    const target=new BufferTarget();
    const output=new Output({format:new Mp4OutputFormat(),target});
    const conversion=await Conversion.init({input,output,trim:{start,end},audio:{discard:true},video:{codec:'avc',forceTranscode:true},tags:{}});
    if(!conversion.isValid)throw Error('unsupported');
    conversion.onProgress=f=>progress(Math.round(f*100));
    await conversion.execute();
    if(!target.buffer?.byteLength)throw Error('empty');
    const url=URL.createObjectURL(new Blob([target.buffer],{type:'video/mp4'}));
    const a=document.createElement('a');
    a.href=url;a.download='jump-'+start.toFixed(3)+'-'+end.toFixed(3)+'.mp4';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  } finally {input.dispose()}
}

