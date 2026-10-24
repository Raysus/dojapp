import test from 'node:test'
import assert from 'node:assert/strict'
import { isDemoUser, maintainerUsers } from './demo-users.mjs'
test('current and legacy demos are hidden, real accounts remain visible', () => {
  for (const email of ['alumno@demo.dojirapp.cl','demo.isshin@dojirapp.cl','demo.profesor@dojirapp.cl','sensei@dojo.cl','alumno@dojo.cl']) assert.equal(isDemoUser({email}),true)
  for (const email of ['ra.guti.el@gmail.com','demo.person@example.com','person@dojirapp.cl','person@notdemo.dojirapp.cl']) assert.equal(isDemoUser({email,name:'Demo'}),false)
  assert.deepEqual(maintainerUsers([{email:'real@example.com'},{email:'demo.alumno@dojirapp.cl'}]),[{email:'real@example.com'}])
})
