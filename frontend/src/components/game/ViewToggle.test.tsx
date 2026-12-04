import { render, renderHook, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ViewToggle, useViewMode } from './ViewToggle'

beforeEach(() => window.localStorage.clear())

describe('useViewMode', () => {
  it('defaults to fallback', () => {
    const { result } = renderHook(() => useViewMode('a', 'list'))
    expect(result.current[0]).toBe('list')
  })

  it('persists per page', () => {
    const first = renderHook(() => useViewMode('a', 'list'))
    act(() => first.result.current[1]('cards'))
    expect(first.result.current[0]).toBe('cards')
    first.unmount()
    expect(renderHook(() => useViewMode('a', 'list')).result.current[0]).toBe('cards')
    expect(renderHook(() => useViewMode('b', 'list')).result.current[0]).toBe('list')
    expect(window.localStorage.getItem('courtside.view.a')).toBe('cards')
  })

  it('bad storage value falls back', () => {
    window.localStorage.setItem('courtside.view.a', 'grid')
    expect(renderHook(() => useViewMode('a', 'cards')).result.current[0]).toBe('cards')
  })

  it('ignores a localStorage that throws', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { result } = renderHook(() => useViewMode('a', 'list'))
    expect(result.current[0]).toBe('list')
    act(() => result.current[1]('cards'))
    expect(result.current[0]).toBe('cards')
    get.mockRestore()
    set.mockRestore()
  })
})

describe('ViewToggle', () => {
  it('aria-pressed reflects mode', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<ViewToggle mode="cards" onChange={onChange} />)
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(onChange).toHaveBeenCalledWith('list')
    rerender(<ViewToggle mode="list" onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  })
})
