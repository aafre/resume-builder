import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import KeywordMatchModal, { resumeToText } from '../KeywordMatchModal';
import { renderWithProviders as render } from '../../test-utils';
import type { UseIconRegistryReturn } from '../../hooks/useIconRegistry';
import type { ContactInfo, Section } from '../../types';

const contact = { name: 'A', location: 'Leeds', email: 'secret@x.com', phone: '1' } as ContactInfo;
const sections: Section[] = [
  { name: 'Skills', type: 'inline-list', content: ['**Python**', 'C++', 'snake_case'] },
  {
    name: 'Experience',
    type: 'experience',
    content: [{ company: '[Acme](https://a.co/docker)', title: 'Dev', dates: '2020', description: ['Ran *Kubernetes*'], icon: 'aws.png' }],
  },
];

function Harness() {
  const [job, setJob] = useState('');
  return (
    <KeywordMatchModal
      onClose={() => {}}
      contactInfo={contact}
      sections={sections}
      jobText={job}
      onJobTextChange={setJob}
      templateId="modern"
      iconRegistry={{} as UseIconRegistryReturn}
      setSections={() => {}}
    />
  );
}

describe('KeywordMatchModal', () => {
  it('reads only visible words', () => {
    const text = resumeToText(contact, sections);
    for (const word of ['Leeds', 'Python', 'C++', 'snake_case', 'Acme', 'Ran Kubernetes']) expect(text).toContain(word);
    for (const hidden of ['*', 'docker', 'aws', 'secret']) expect(text).not.toContain(hidden);
  });

  it('splits job keywords into missing and found', async () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Job description'), {
      target: { value: 'Requirements: Python, C++, Kubernetes and Terraform. Docker experience.' },
    });
    const missing = (await screen.findByText(/^Missing/)).closest('section')!;
    const found = screen.getByText(/^Found/).closest('section')!;
    expect(within(missing).getByText('terraform')).toBeInTheDocument();
    expect(within(missing).getByText('docker')).toBeInTheDocument();
    expect(within(found).getByText('python')).toBeInTheDocument();
    expect(within(found).getByText('c++')).toBeInTheDocument();
    expect(within(found).getByText('kubernetes')).toBeInTheDocument();
  });

  it('says so when the text has no keywords', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'the and of' } });
    expect(screen.getByText(/No clear keywords/)).toBeInTheDocument();
  });
});
