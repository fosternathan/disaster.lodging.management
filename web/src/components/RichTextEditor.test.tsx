import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RichTextEditor, isRichTextEmpty, sanitizeHtml } from './RichTextEditor'

afterEach(() => {
  cleanup()
  // @ts-expect-error jsdom has no execCommand; tests install and remove a stub.
  delete document.execCommand
})

function setup(value = '') {
  const onChange = vi.fn()
  render(
    <FluentProvider theme={webLightTheme}>
      <RichTextEditor value={value} onChange={onChange} ariaLabel="Notes" />
    </FluentProvider>,
  )
  return { onChange, editor: screen.getByRole('textbox', { name: 'Notes' }) }
}

describe('sanitizeHtml', () => {
  it('keeps basic formatting and drops scripts, handlers and unknown attributes', () => {
    const html = '<p onclick="x()" class="MsoNormal"><b>bold</b><script>alert(1)</script><img src=x onerror=alert(1)></p>'

    expect(sanitizeHtml(html)).toBe('<p><b>bold</b></p>')
  })

  it('keeps safe pasted styles and drops the rest', () => {
    expect(sanitizeHtml('<span style="color:red;font-family:Calibri">hi</span>')).toBe('<span style="color:red">hi</span>')
  })

  it('keeps tables with borders and embedded images, but not external images', () => {
    expect(sanitizeHtml('<table onclick="x()"><tr><td colspan="2">a</td></tr></table>')).toBe(
      '<table style="border-collapse:collapse;margin:4px 0"><tbody><tr><td colspan="2" style="border:1px solid #8a8886;padding:4px 8px;vertical-align:top">a</td></tr></tbody></table>',
    )
    expect(sanitizeHtml('<img src="data:image/png;base64,AAAA">')).toContain('src="data:image/png;base64,AAAA"')
    expect(sanitizeHtml('<img src="https://tracker.example/x.png">')).toBe('')
    expect(sanitizeHtml('<img src="data:image/svg+xml;base64,AAAA">')).toBe('')
  })

  it('only allows http, https and mailto links and opens them safely', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeHtml('<a href="https://example.org" onclick="y()">x</a>')).toBe(
      '<a href="https://example.org" target="_blank" rel="noopener noreferrer">x</a>',
    )
  })

  it('unwraps unknown tags but keeps their text', () => {
    expect(sanitizeHtml('<font color="red">hi</font>')).toBe('hi')
  })

  it('escapes legacy plain-text notes and keeps their line breaks', () => {
    expect(sanitizeHtml('a < b\nsecond & line')).toBe('a &lt; b<br>second &amp; line')
    expect(sanitizeHtml(null)).toBe('')
  })

  it('treats empty markup as empty', () => {
    expect(isRichTextEmpty('<p><br></p>')).toBe(true)
    expect(isRichTextEmpty('<p>hi</p>')).toBe(false)
    expect(isRichTextEmpty('<ul><li></li></ul>')).toBe(false)
  })
})

describe('RichTextEditor', () => {
  it('shows the formatting toolbar from the design', () => {
    setup()

    for (const name of ['Bold', 'Italic', 'Underline', 'Insert link', 'Remove link', 'Clear formatting', 'Bulleted list', 'Numbered list', 'Text color', 'Highlight color', 'Strikethrough', 'Insert table', 'Insert image']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'Format' })).toBeInTheDocument()
  })

  it('loads the value as sanitized rich text', () => {
    const { editor } = setup('<p>Hello <b>there</b></p><script>x</script>')

    expect(editor.innerHTML).toBe('<p>Hello <b>there</b></p>')
  })

  it('emits sanitized HTML when the user types, and an empty string when cleared', () => {
    const { editor, onChange } = setup()

    editor.innerHTML = '<p>typed</p><script>x</script>'
    fireEvent.input(editor)
    expect(onChange).toHaveBeenLastCalledWith('<p>typed</p>')

    editor.innerHTML = '<p><br></p>'
    fireEvent.input(editor)
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('applies toolbar commands to the selection', async () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as unknown as typeof document.execCommand
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: 'Bold' }))
    await user.click(screen.getByRole('button', { name: 'Numbered list' }))
    await user.click(screen.getByRole('button', { name: 'Format' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Heading 2' }))

    expect(exec).toHaveBeenCalledWith('bold', false, undefined)
    expect(exec).toHaveBeenCalledWith('insertOrderedList', false, undefined)
    expect(exec).toHaveBeenCalledWith('formatBlock', false, 'H2')
  })

  it('only inserts safe links', async () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as unknown as typeof document.execCommand
    const prompt = vi.spyOn(window, 'prompt')
    const user = userEvent.setup()
    setup()

    prompt.mockReturnValueOnce('javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Insert link' }))
    expect(exec).not.toHaveBeenCalled()

    prompt.mockReturnValueOnce('https://example.org')
    await user.click(screen.getByRole('button', { name: 'Insert link' }))
    expect(exec).toHaveBeenCalledWith('createLink', false, 'https://example.org')
    prompt.mockRestore()
  })

  it('keeps pasted HTML formatting, sanitized', () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as unknown as typeof document.execCommand
    const { editor } = setup()

    fireEvent.paste(editor, {
      clipboardData: { files: [], getData: (type: string) => (type === 'text/html' ? '<p><b>Hi</b><script>x()</script></p>' : 'Hi') },
    })

    expect(exec).toHaveBeenCalledWith('insertHTML', false, '<p><b>Hi</b></p>')
  })

  it('inserts a table from the toolbar', async () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as unknown as typeof document.execCommand
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('2x2')
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: 'Insert table' }))

    expect(exec).toHaveBeenCalledWith('insertHTML', false, expect.stringContaining('<table><tbody><tr><td><br></td><td><br></td></tr>'))
    prompt.mockRestore()
  })

  it('applies text and highlight colours as inline styles', async () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as unknown as typeof document.execCommand
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: 'Text color' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Red' }))
    await user.click(screen.getByRole('button', { name: 'Highlight color' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Yellow' }))

    expect(exec).toHaveBeenCalledWith('styleWithCSS', false, 'true')
    expect(exec).toHaveBeenCalledWith('foreColor', false, '#c50f1f')
    expect(exec).toHaveBeenCalledWith('hiliteColor', false, '#ffff00')
  })
})
