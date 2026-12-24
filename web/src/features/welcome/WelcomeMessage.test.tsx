import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ message: undefined as string | undefined }));
vi.mock('./welcome.api', () => ({ useWelcomeMessage: () => ({ data: mocks.message }) }));

import { WelcomeMessage } from './WelcomeMessage';

const renderMessage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <WelcomeMessage />
    </FluentProvider>,
  );

describe('WelcomeMessage', () => {
  afterEach(() => cleanup());

  it('opens expanded and can be hidden and shown again', async () => {
    mocks.message = '<h2>Welcome</h2>';
    const user = userEvent.setup();
    renderMessage();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Hide welcome message' }));
    expect(screen.getByText('Welcome')).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Show welcome message' }));
    expect(screen.getByText('Welcome')).toBeVisible();
  });

  it.each([undefined, '', '<p><br></p>'])('shows nothing for %j', (message) => {
    mocks.message = message;
    renderMessage();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('removes scripts and event handlers, and opens links in a new tab', () => {
    mocks.message = '<p onclick="x()">Hi <a href="https://www.google.com">Help</a></p><script>alert(1)</script>';
    const { container } = renderMessage();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('[onclick]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Help' })).toHaveAttribute('target', '_blank');
  });
});
