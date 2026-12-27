class MMC4 extends Mapper9 {
 write(a,v){
  if((a&0xf000)===0xa000){this.prgBank=v&15;this.loadRomBank(this.prgBank,0x8000)}
  else super.write(a,v)
 }
 latchAccess(a){super.latchAccess(a&0xfff8)}
 loadROM(){
  this.loadRomBank(0,0x8000);this.loadRomBank(this.nes.rom.romCount-1,0xc000);
  this.loadCHRROM();this.loadBatteryRam();this.nes.cpu.requestIrq(this.nes.cpu.IRQ_RESET);
 }
}
