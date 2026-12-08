import { expect } from 'chai'
import { orderDownloadState } from '../src/components/tools/orderDownloadState.js'
const outputs=[{outputId:'first'},{outputId:'later'}]
describe('order download state',()=>{
  it('preserves manual orders',()=>expect(orderDownloadState(outputs,{},undefined).downloadableOutputIds).to.deep.equal(['first','later']))
  it('does not grant from page configuration or pending/failed receipt',()=>{for(const status of [null,'pending','failed'])expect(orderDownloadState(outputs,{acceptanceStatus:status},'auto').downloadableOutputIds).to.deep.equal([])})
  it('grants only the accepted output of the frozen order',()=>expect(orderDownloadState(outputs,{acceptanceMode:'auto',acceptanceStatus:'accepted',acceptedOutputId:'first'},'manual').downloadableOutputIds).to.deep.equal(['first']))
})
