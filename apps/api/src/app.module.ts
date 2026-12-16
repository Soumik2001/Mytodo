import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { SecurityController } from './auth/security.controller.js';
import { Db } from './db.js';
import { FeedController } from './feed.controller.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { GifsController } from './gifs.controller.js';
import { MembersController } from './members.controller.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { TasksController } from './tasks.controller.js';
import { TeamController } from './team.controller.js';
import { ArchiveService } from './archive.service.js';
import { ClientsController } from './clients.controller.js';
import { TeamService } from './team.service.js';

@Module({
  controllers: [AuthController, SecurityController, TasksController, MembersController, FeedController, FilesController, GifsController, PushController, TeamController, ClientsController],
  providers: [
    Db,
    FilesService,
    PushService,
    RealtimeGateway,
    TeamService,
    ArchiveService,
    // Every route needs a signed-in user unless it is marked @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
