// src/components/blog/__tests__/AuthorBio.test.tsx

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AuthorBio from '../AuthorBio';

describe('AuthorBio', () => {
  it('names Amit as the author', () => {
    render(
      <MemoryRouter>
        <AuthorBio />
      </MemoryRouter>
    );

    expect(screen.getByText('Amit')).toBeInTheDocument();
    expect(
      screen.getByText('Amit builds and maintains EasyFreeResume.')
    ).toBeInTheDocument();
  });
});
