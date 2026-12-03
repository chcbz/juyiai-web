import {expect} from 'chai'
import {transcript,videoRef} from '../src/components/tools/subtitles.js'
describe('subtitle quick tool',()=>{
 it('accepts BV ids and preserves part from a full video link',()=>{expect(videoRef('BV1xx411c7mD')).to.deep.equal({bv:'BV1xx411c7mD',part:1});expect(videoRef('https://www.bilibili.com/video/BV1xx411c7mD/?p=3').part).to.equal(3);expect(()=>videoRef('https://other.com/video/BV1xx411c7mD')).to.throw();expect(()=>videoRef('https://www.bilibili.com/video/BV1xx411c7mD/?p=-1')).to.throw()})
 it('extracts real caption text without inventing missing cues',()=>{expect(transcript('\ufeff{"body":[{"content":" 开场 "},{"content":"第二行"}]}')).to.equal('开场\n第二行');for(const invalid of ['{}','{"body":[]}','{"body":[{}]}'])expect(()=>transcript(invalid)).to.throw()})
})
