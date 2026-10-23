import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { AdminService } from './admin.service';
import {
  AssignUserToDojoDto,
  CreateAdminContentDto,
  CreateAdminUserDto,
  CreateDojoDto,
  CreateGradeDto,
  CreateOrganizationDto,
  CreateStyleDto,
  OrganizationRepresentativeDto,
  UpdateAdminUserDto,
  UpdateDojoDto,
  UpdateGradeDto,
  UpdateOrganizationDto,
  UpdateStyleDto,
  RegistryUsersQueryDto,
} from './dto/admin.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private adminService: AdminService) {}

  @Get('health')
  health() {
    return this.adminService.health();
  }

  @Get('meta')
  meta() {
    return this.adminService.meta();
  }

  @Get('stats')
  async stats() {
    return this.adminService.stats();
  }

  @Get('registry/users')
  registryUsers(@Query() query: RegistryUsersQueryDto) {
    return this.adminService.registryUsers(query);
  }

  @Get('registry/users/:id')
  registryUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.registryUser(id);
  }

  @Get('registry/summary')
  registrySummary() {
    return this.adminService.registrySummary();
  }

  @Get('users')
  async listUsers() {
    return this.adminService.listUsers();
  }

  @Post('users')
  async createUser(@Body() body: CreateAdminUserDto) {
    return this.adminService.createUser(body);
  }

  @Patch('users/:userId')
  async updateUser(
    @Param('userId') userId: string,
    @Body() body: UpdateAdminUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateUser(userId, body, req.user.sub);
  }

  @Delete('users/:userId')
  async deleteUser(
    @Param('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.deleteUser(userId, req.user.sub);
  }

  @Post('users/:userId/assign')
  async assignUserToDojo(
    @Param('userId') userId: string,
    @Body() body: AssignUserToDojoDto,
  ) {
    return this.adminService.assignUserToDojo(userId, body);
  }

  @Delete('users/:userId/dojos/:dojoId')
  async unassignUserFromDojo(
    @Param('userId') userId: string,
    @Param('dojoId') dojoId: string,
  ) {
    return this.adminService.unassignUserFromDojo(userId, dojoId);
  }

  @Get('styles')
  async listStyles() {
    return this.adminService.listStyles();
  }

  @Post('styles')
  async createStyle(@Body() body: CreateStyleDto) {
    return this.adminService.createStyle(body);
  }

  @Patch('styles/:styleId')
  async updateStyle(
    @Param('styleId') styleId: string,
    @Body() body: UpdateStyleDto,
  ) {
    return this.adminService.updateStyle(styleId, body);
  }

  @Delete('styles/:styleId')
  async deleteStyle(@Param('styleId') styleId: string) {
    return this.adminService.deleteStyle(styleId);
  }

  @Get('styles/:styleId/grades')
  async listGradesByStyle(@Param('styleId') styleId: string) {
    return this.adminService.listGradesByStyle(styleId);
  }

  @Post('grades')
  async createGrade(@Body() body: CreateGradeDto) {
    return this.adminService.createGrade(body);
  }

  @Patch('grades/:gradeId')
  async updateGrade(
    @Param('gradeId') gradeId: string,
    @Body() body: UpdateGradeDto,
  ) {
    return this.adminService.updateGrade(gradeId, body);
  }

  @Delete('grades/:gradeId')
  async deleteGrade(@Param('gradeId') gradeId: string) {
    return this.adminService.deleteGrade(gradeId);
  }

  @Get('organizations')
  async listOrganizations() {
    return this.adminService.listOrganizations();
  }

  @Post('organizations')
  async createOrganization(@Body() body: CreateOrganizationDto) {
    return this.adminService.createOrganization(body);
  }

  @Patch('organizations/:organizationId')
  async updateOrganization(
    @Param('organizationId') organizationId: string,
    @Body() body: UpdateOrganizationDto,
  ) {
    return this.adminService.updateOrganization(organizationId, body);
  }

  @Post('organizations/:organizationId/representatives')
  async addOrganizationRepresentative(
    @Param('organizationId') organizationId: string,
    @Body() body: OrganizationRepresentativeDto,
  ) {
    return this.adminService.addOrganizationRepresentative(
      organizationId,
      body.userId,
    );
  }

  @Delete('organizations/:organizationId/representatives/:userId')
  async removeOrganizationRepresentative(
    @Param('organizationId') organizationId: string,
    @Param('userId') userId: string,
  ) {
    return this.adminService.removeOrganizationRepresentative(
      organizationId,
      userId,
    );
  }

  @Get('dojos')
  async listDojos() {
    return this.adminService.listDojos();
  }

  @Post('dojos')
  async createDojo(@Body() body: CreateDojoDto) {
    return this.adminService.createDojo(body);
  }

  @Patch('dojos/:dojoId')
  async updateDojo(
    @Param('dojoId') dojoId: string,
    @Body() body: UpdateDojoDto,
  ) {
    return this.adminService.updateDojo(dojoId, body);
  }

  @Get('dojos/:dojoId/grades')
  async listGrades(@Param('dojoId') dojoId: string) {
    return this.adminService.listGrades(dojoId);
  }

  @Get('contents')
  async listContents() {
    return this.adminService.listContents();
  }

  @Post('dojos/:dojoId/contents')
  async createContent(
    @Param('dojoId') dojoId: string,
    @Body() body: CreateAdminContentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.createContent(dojoId, req.user.sub, body);
  }
}
