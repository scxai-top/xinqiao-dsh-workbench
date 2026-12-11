import test from 'node:test'
import assert from 'node:assert/strict'
import {installationVersion,newerInstallationVersion} from './installation-version.js'
test('fixed-reference update precedence handles release, prerelease and build metadata',()=>{
 for(const [current,target,newer] of [
  ['0.200.0','0.166.0',false],['0.166.0','0.166.0',false],['0.166.0','0.167.0',true],
  ['0.166.0-rc.2','0.166.0-rc.3',true],['0.166.0-rc.10','0.166.0-rc.2',false],
  ['0.166.0','0.166.0-rc.3',false],['0.166.0-rc.3','0.166.0',true],
  ['0.166.0-1','0.166.0-alpha',true],['0.166.0-rc','0.166.0-rc.1',true],
  ['0.166.0+local','0.166.0+other',false],['0.166.0-rc.2+local','0.166.0-rc.3+other',true],
  ['0.166.0-alpha.beta','0.166.0-beta',true],
 ])assert.equal(newerInstallationVersion(current,target),newer,`${current} -> ${target}`)
 for(const value of ['latest','1.2','01.2.3','1.2.3-01','1.2.3-','1.2.3+','1.2.3-a..b','1.2.3-rc_2','1.2.3;echo secret'])
  assert.throws(()=>installationVersion(value),TypeError,value)
})
