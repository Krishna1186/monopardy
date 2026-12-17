import { expect, it } from 'vitest';
import { projectOrigin } from './supabaseTransport';

it('strips paths and slashes from the Supabase URL', () => {
  expect(projectOrigin('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co');
  expect(projectOrigin(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co');
  expect(projectOrigin('https://abc.supabase.co')).toBe('https://abc.supabase.co');
});
