import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import Tip from '../Tip';

it('opens on tap only when the control has nothing else to do', () => {
  render(
    <>
      <Tip info text="What this means"><button>About</button></Tip>
      <Tip text="Takes it back"><button>Undo</button></Tip>
    </>
  );
  fireEvent.click(screen.getByText('Undo'));
  expect(screen.queryByText('Takes it back')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('About'));
  expect(screen.getByText('What this means')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByText('What this means')).not.toBeInTheDocument();
});
