import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('../api/client', () => ({ apiClient: { post: mocks.post } }))

import { LoginPage } from './LoginPage'

const renderLogin = (props: Partial<Parameters<typeof LoginPage>[0]> = {}) => {
  const onSessionStarted = vi.fn()
  const onMicrosoftSignIn = vi.fn()
  render(
    <FluentProvider theme={webLightTheme}>
      <LoginPage onSessionStarted={onSessionStarted} onMicrosoftSignIn={onMicrosoftSignIn} {...props} />
    </FluentProvider>,
  )
  return { onSessionStarted, onMicrosoftSignIn }
}

afterEach(() => {
  cleanup()
  mocks.post.mockReset()
  localStorage.clear()
})

describe('LoginPage', () => {
  it('disables Microsoft sign-in when Entra ID is not configured for this build', () => {
    renderLogin()

    expect(screen.getByRole('button', { name: 'Sign in with Microsoft' })).toBeDisabled()
    expect(screen.getByText(/Microsoft sign-in is not set up/)).toBeInTheDocument()
  })

  it('emails a code, then signs in with it and hands back the session token', async () => {
    const user = userEvent.setup()
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockResolvedValueOnce({ status: 200, data: { token: 'lo_session' } })
    const { onSessionStarted } = renderLogin()

    await user.type(screen.getByRole('textbox', { name: /Email address/ }), ' viewer@example.org ')
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect(mocks.post).toHaveBeenCalledWith('/auth/email/code', { email: 'viewer@example.org' })

    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '123456')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(mocks.post).toHaveBeenLastCalledWith('/auth/email/sign-in', { email: 'viewer@example.org', code: '123456' })
    expect(onSessionStarted).toHaveBeenCalledWith('lo_session')
    expect(localStorage.getItem('lodgingops.rememberedEmail')).toBeNull()
  })

  it('remembers the email address, and nothing else, when asked to', async () => {
    const user = userEvent.setup()
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockResolvedValueOnce({ status: 200, data: { token: 'lo_session' } })
    const { onSessionStarted } = renderLogin()

    await user.type(screen.getByRole('textbox', { name: /Email address/ }), ' viewer@example.org ')
    await user.click(screen.getByRole('checkbox', { name: 'Remember my email address on this computer' }))
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '123456')
    // Not before the code is accepted, so a mistyped address is never remembered.
    expect(localStorage.getItem('lodgingops.rememberedEmail')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(onSessionStarted).toHaveBeenCalledWith('lo_session')
    expect({ ...localStorage }).toEqual({ 'lodgingops.rememberedEmail': 'viewer@example.org' })
  })

  it('fills in the remembered address, still asks for a code, and forgets it when unticked', async () => {
    const user = userEvent.setup()
    localStorage.setItem('lodgingops.rememberedEmail', 'viewer@example.org')
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockResolvedValueOnce({ status: 200, data: { token: 'lo_session' } })
    renderLogin()

    const remember = screen.getByRole('checkbox', { name: 'Remember my email address on this computer' })
    expect(screen.getByRole('textbox', { name: /Email address/ })).toHaveValue('viewer@example.org')
    expect(remember).toBeChecked()
    expect(mocks.post).not.toHaveBeenCalled()

    await user.click(remember)
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '123456')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(localStorage.getItem('lodgingops.rememberedEmail')).toBeNull()
  })

  it('shows the API message when the code is wrong', async () => {
    const user = userEvent.setup()
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockRejectedValueOnce(Object.assign(new Error('bad'), { isAxiosError: true, response: { status: 400, data: 'The code is incorrect or has expired. Request a new code and try again.' } }))
    const { onSessionStarted } = renderLogin()

    await user.type(screen.getByRole('textbox', { name: /Email address/ }), 'viewer@example.org')
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '000000')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('The code is incorrect or has expired. Request a new code and try again.')).toBeInTheDocument()
    expect(onSessionStarted).not.toHaveBeenCalled()
  })

  it('shows why the user was sent here', () => {
    renderLogin({ message: 'Your session has ended. Sign in again.' })

    expect(screen.getByText('Your session has ended. Sign in again.')).toBeInTheDocument()
  })
})
