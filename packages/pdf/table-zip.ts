// Deterministic, uncompressed ZIP: small document exports need neither ZIP64 nor a browser dependency.
export function tableZip(entries: {name:string;data:string|Uint8Array}[]):Uint8Array {
  const local:Buffer[]=[],central:Buffer[]=[];let offset=0;
  const crc=(bytes:Buffer)=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;};
  for(const entry of entries){
    const name=Buffer.from(entry.name),bytes=Buffer.from(entry.data);
    if(offset+bytes.length>32*1024*1024)throw new Error('TABLE_EXPORT_LIMIT');
    const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800,6);header.writeUInt16LE(33,12);header.writeUInt32LE(crc(bytes),14);header.writeUInt32LE(bytes.length,18);header.writeUInt32LE(bytes.length,22);header.writeUInt16LE(name.length,26);
    const directory=Buffer.alloc(46);directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);header.copy(directory,6,4,30);directory.writeUInt32LE(offset,42);
    local.push(header,name,bytes);central.push(directory,name);offset+=header.length+name.length+bytes.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
