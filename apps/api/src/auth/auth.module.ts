import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthState } from './auth.state';

@Module({
  controllers: [AuthController],
  providers: [AuthState],
  exports: [AuthState],
})
export class AuthModule {}
