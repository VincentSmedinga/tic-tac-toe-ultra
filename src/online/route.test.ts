import { describe, expect, it } from 'vitest'
import { gamePath, parseRoute, replaceWith, roomPath, worldPath } from './route.ts'

describe('replaceWith', () => {
  it('puts another address in the place of this one, without a new entry in the history', () => {
    window.history.pushState(null, '', '/kamer/BCDF')
    const entries = window.history.length
    replaceWith('/wereld/abcdefghijklmnop')
    expect(window.location.pathname).toBe('/wereld/abcdefghijklmnop')
    expect(window.history.length).toBe(entries)
    window.history.replaceState(null, '', '/')
  })
})

describe('parseRoute', () => {
  it('knows the start screen, and takes anything it does not know for it', () => {
    expect(parseRoute('/')).toEqual({ name: 'start' })
    expect(parseRoute('/nope')).toEqual({ name: 'start' })
    expect(parseRoute('/kamer')).toEqual({ name: 'start' })
    expect(parseRoute('/kamer/BCDF/extra')).toEqual({ name: 'start' })
  })

  it('knows the game on one screen', () => {
    expect(parseRoute('/samen')).toEqual({ name: 'local' })
    expect(parseRoute('/samen/')).toEqual({ name: 'local' })
  })

  it('knows the game against bots, also at its old address', () => {
    expect(parseRoute('/bot')).toEqual({ name: 'bot' })
    expect(parseRoute('/bot/')).toEqual({ name: 'bot' })
    expect(parseRoute('/bot/meer')).toEqual({ name: 'start' })
    expect(parseRoute('/computer')).toEqual({ name: 'bot' })
    expect(parseRoute('/computer/')).toEqual({ name: 'bot' })
    expect(parseRoute('/computer/meer')).toEqual({ name: 'start' })
  })

  it('knows the statistics', () => {
    expect(parseRoute('/statistieken')).toEqual({ name: 'stats' })
    expect(parseRoute('/statistieken/')).toEqual({ name: 'stats' })
    expect(parseRoute('/statistieken/meer')).toEqual({ name: 'start' })
  })

  it('knows the page about the game', () => {
    expect(parseRoute('/info')).toEqual({ name: 'info' })
    expect(parseRoute('/info/')).toEqual({ name: 'info' })
    expect(parseRoute('/info/meer')).toEqual({ name: 'start' })
  })

  it('knows the settings', () => {
    expect(parseRoute('/instellingen')).toEqual({ name: 'settings' })
    expect(parseRoute('/instellingen/')).toEqual({ name: 'settings' })
    expect(parseRoute('/instellingen/meer')).toEqual({ name: 'start' })
  })

  it('knows a room, also when the code was typed in lower case', () => {
    expect(parseRoute('/kamer/BCDF')).toEqual({ name: 'room', code: 'BCDF' })
    expect(parseRoute('/kamer/bcdf')).toEqual({ name: 'room', code: 'BCDF' })
  })

  it('says so when the address of a room is no code', () => {
    for (const path of ['/kamer/ABCD', '/kamer/BCD', '/kamer/BCDFG', '/kamer/12ab']) {
      expect(parseRoute(path)).toEqual({ name: 'start', notice: 'bad-code' })
    }
  })

  it('makes the address of a room', () => {
    expect(roomPath('BCDF')).toBe('/kamer/BCDF')
  })

  it('knows the list of played games and one game', () => {
    expect(parseRoute('/spellen')).toEqual({ name: 'games' })
    expect(parseRoute('/spel/abcdefghijklmnop')).toEqual({ name: 'game', id: 'abcdefghijklmnop' })
    expect(parseRoute('/spel')).toEqual({ name: 'start' })
    expect(parseRoute('/spel/a/b')).toEqual({ name: 'start' })
  })

  it('makes the address of a game', () => {
    expect(gamePath('abcdefghijklmnop')).toBe('/spel/abcdefghijklmnop')
    expect(gamePath('a/b')).toBe('/spel/a%2Fb')
  })

  it('knows a world by its id, and takes any other address for the start screen', () => {
    expect(parseRoute('/wereld/abcdefghijklmnop')).toEqual({
      name: 'world',
      id: 'abcdefghijklmnop',
    })
    expect(parseRoute('/wereld')).toEqual({ name: 'start' })
    expect(parseRoute('/wereld/kort')).toEqual({ name: 'start' })
    expect(parseRoute('/wereld/abcdefghijklmnop/x')).toEqual({ name: 'start' })
    expect(worldPath('abcdefghijklmnop')).toBe('/wereld/abcdefghijklmnop')
  })
})
