import { describe, expect, it } from 'vitest';
import { letterhead } from './letterhead';

const base = { name: '', company: '', phone: '', city: '', email: '' };

describe('letterhead', () => {
  it('company on top, the master and contacts below', () => {
    expect(letterhead({ ...base, name: 'Сергей Ковалёв', company: 'Потолки Ковалёва', phone: '+7 912 555-20-30', city: 'Екатеринбург', email: 'k@mail.ru', logo: 'data:image/jpeg;base64,x' }))
      .toEqual({ title: 'Потолки Ковалёва', lines: ['Сергей Ковалёв · +7 912 555-20-30', 'Екатеринбург · k@mail.ru'], logo: 'data:image/jpeg;base64,x' });
  });
  it('without a company the name is the title', () => {
    expect(letterhead({ ...base, name: 'Сергей', phone: '+7 912 555-20-30' }))
      .toEqual({ title: 'Сергей', lines: ['+7 912 555-20-30'], logo: undefined });
  });
  it('a phone alone still makes a header', () => {
    expect(letterhead({ ...base, phone: '+7 912 555-20-30' })).toEqual({ title: '+7 912 555-20-30', lines: [], logo: undefined });
  });
  it('an empty profile makes none', () => {
    expect(letterhead(base)).toBeNull();
    expect(letterhead({ ...base, city: 'Екатеринбург' })).toBeNull();
  });
});
