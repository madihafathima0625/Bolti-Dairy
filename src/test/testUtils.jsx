import { fireEvent, render as renderBase, screen } from '@testing-library/react';

export function startApp() {
  const startButton = screen.queryByRole('button', { name: 'शुरू करें' });
  if (startButton) fireEvent.click(startButton);
}

export function render(ui, options) {
  const result = renderBase(ui, options);
  startApp();
  return result;
}

export const renderWithoutStarting = renderBase;
