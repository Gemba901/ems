import { IsString, IsNotEmpty, MinLength, IsOptional, IsEmail } from 'class-validator';
import { Expose } from 'class-transformer';

// define expected payload and its validation rules
export class VerifyFirstTimeDto{
    @Expose()
    @IsOptional()
    @IsString()
    phoneOrEmail?: string;

    @Expose()
    @IsOptional()
    @IsString()
    @IsNotEmpty({ message: 'Employee code cannot be blank' })
    employeeCode?: string;
}

export class CreatePasswordDto {
    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Setup token is required' })
    setupToken!: string;

    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'New password is required' })
    // Matches PASSWORD_MIN_LENGTH in apps/web/lib/auth/password-rules.ts.
    @MinLength(8, { message: 'Password must be at least 8 characters' })
    newPassword!: string;
}

export class LoginDto {
    @Expose()
    @IsOptional()
    @IsString()
    phoneOrEmail?: string;

    @Expose()
    @IsOptional()
    @IsString()
    @IsNotEmpty({ message: 'Employee code cannot be blank' })
    employeeCode?: string;

    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Password is required' })
    @MinLength(6, { message: 'Password must be at least 6 characters' })
    password!: string;
}

export class ForgotPasswordDto {
    @Expose()
    @IsEmail({}, { message: 'Please enter a valid email address' })
    email!: string;
}

export class ResetPasswordDto {
    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Reset token is required' })
    token!: string;

    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'New password is required' })
    // Matches PASSWORD_MIN_LENGTH in apps/web/lib/auth/password-rules.ts.
    @MinLength(8, { message: 'Password must be at least 8 characters' })
    newPassword!: string;
}

export class VerifyTempPasswordDto {
    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Temporary password is required' })
    tempPassword!: string;
}

export class SelectOrgDto {
    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Selection token is required' })
    selectionToken!: string;

    @Expose()
    @IsString()
    @IsNotEmpty({ message: 'Organization ID is required' })
    organizationId!: string;
}
