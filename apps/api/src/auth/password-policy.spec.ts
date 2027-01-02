import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePasswordDto, ResetPasswordDto } from './dto/auth.dto';
import { passwordProblem } from './password-policy';

describe('passwordProblem', () => {
  it('accepts 8+ characters with three of the four character checks', () => {
    expect(passwordProblem('Abcdefg1')).toBeNull();
    expect(passwordProblem('abcdefg1!')).toBeNull();
    expect(passwordProblem('ABCDEF1!')).toBeNull();
  });

  it('rejects short, long, plain and non-string passwords', () => {
    expect(passwordProblem('Abc12!')).toMatch('at least 8 characters');
    expect(passwordProblem(`Aa1!${'x'.repeat(197)}`)).toMatch('at most 200');
    expect(passwordProblem('alllowercaseletters')).toMatch('three');
    expect(passwordProblem('abcdefgh12')).toMatch('three');
    expect(passwordProblem(undefined)).toMatch('at least 8');
    expect(passwordProblem(12345678)).toMatch('at least 8');
  });
});

async function messages(
  Dto: new () => object,
  plain: object,
): Promise<string[]> {
  const errors = await validate(plainToInstance(Dto, plain));
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('password DTOs', () => {
  const MIX =
    'Mix at least three of: capital letters, small letters, numbers and symbols.';

  it('CreatePasswordDto uses the shared rule', async () => {
    expect(
      await messages(CreatePasswordDto, {
        setupToken: 't',
        newPassword: 'abcdefgh',
      }),
    ).toContain(MIX);
    expect(
      await messages(CreatePasswordDto, {
        setupToken: 't',
        newPassword: 'Abcdefg1',
      }),
    ).toEqual([]);
  });

  it('ResetPasswordDto uses the shared rule', async () => {
    expect(
      await messages(ResetPasswordDto, { token: 't', newPassword: 'abcdefgh' }),
    ).toContain(MIX);
    expect(
      await messages(ResetPasswordDto, { token: 't', newPassword: 'Abcdefg1' }),
    ).toEqual([]);
  });
});
