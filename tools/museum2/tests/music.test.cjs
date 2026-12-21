/* 音樂設定：場景編輯器「🎵 音樂」寫進 scene.music，遊戲用 MuseumAudio.configure 套用 */
const assert=require('assert'),A=require('../audio.js'),fs=require('fs'),path=require('path');
assert.equal(A.songOf('lobby',0),'lobby');assert.equal(A.songOf('e1',0),'empty');
A.configure({songs:{lobby:{...A.builtin.lobby,bpm:120},s_new:{...A.builtin.library,name:'新曲',seed:'library'},f_x:{name:'檔案',file:'audio/f_x.mp3'}},
  rooms:{lobby:{song:'s_new',periods:[null,'f_x',null,null],vol:.5},pets:{song:'不存在'}}});
assert.equal(A.SONGS.lobby.bpm,120);assert.equal(A.songOf('lobby',0),'s_new');assert.equal(A.songOf('lobby',1),'f_x');assert.equal(A.songOf('lobby',2),'s_new');
assert.equal(A.songOf('pets',0),'pets','找不到的曲子退回房間原本的歌');assert.equal(A.songName('lobby'),A.SONGS[A.songOf('lobby')].name);
A.configure({});assert.equal(A.SONGS.lobby.bpm,88,'重新設定會先還原內建曲子');assert.ok(!A.SONGS.s_new);
const m=path.join(__dirname,'../music.json');if(fs.existsSync(m)){A.configure(JSON.parse(fs.readFileSync(m,'utf8')));for(const r of ['lobby','atrium','e1'])for(const p of [0,1,2,3])assert.ok(A.SONGS[A.songOf(r,p)],r+' '+p)}
console.log('music config passed');
