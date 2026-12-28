import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('monta la aplicación y muestra su contenido básico', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'ShoppingList' })).toBeInTheDocument();
  });
});
