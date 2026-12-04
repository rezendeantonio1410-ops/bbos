import { Body, Controller, Post } from "@nestjs/common";
import { Req } from "@nestjs/common";
import { Public } from "./auth.guard";
import { StaffAccessService } from "./staff-access.service";

@Controller("auth/password")
export class StaffPasswordController {
  constructor(private readonly access: StaffAccessService) {}

  @Post("forgot")
  @Public()
  forgot(@Body() body: { email?: string }, @Req() request: any) {
    return this.access.forgot(body.email ?? "", request.ip ?? request.socket?.remoteAddress ?? "unknown");
  }

  @Post("inspect")
  @Public()
  inspect(@Body() body: { token?: string }) {
    return this.access.inspect(body.token ?? "");
  }

  @Post("set")
  @Public()
  set(@Body() body: { token?: string; password?: string }) {
    return this.access.setPassword(body.token ?? "", body.password ?? "");
  }
}
