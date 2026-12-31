import { Plus, Trash, User } from "lucide-react";
import { useFetcher } from "react-router";

import type { ExternalUser } from "db/schema";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { formatShortDate } from "~/utils/date.utils";

import type { action } from "./route";

type ExternalUsersWithNoGataUserListItemProps = {
   user: ExternalUser;
};

export const ExternalUsersWithNoGataUserListItem = ({ user }: ExternalUsersWithNoGataUserListItemProps) => {
   const fetcher = useFetcher<typeof action>();

   const handleAddClick = () => {
      void fetcher.submit({ externalUserId: user.id }, { method: "POST" });
   };

   const handleDeleteClick = () => {
      void fetcher.submit({ externalUserId: user.id }, { method: "DELETE" });
   };

   return (
      <li className="flex gap-2 items-center p-2">
         <Avatar>
            <AvatarImage src={user.picture || undefined} alt="" />
            <AvatarFallback>
               <User />
            </AvatarFallback>
         </Avatar>
         <div className="grow">
            <Typography variant="largeText">{user.name}</Typography>
            <Typography variant="smallText" className="text-gray-500 dark:text-muted-foreground">
               Sist aktiv: {formatShortDate(user.lastSeen)}
            </Typography>
         </div>

         <Button
            size="icon"
            variant="ghost"
            onClick={handleDeleteClick}
            isLoading={fetcher.state !== "idle" && fetcher.formMethod === "DELETE"}
            aria-label="Fjern"
         >
            <Trash />
         </Button>
         <Button
            size="icon"
            variant="ghost"
            onClick={handleAddClick}
            isLoading={fetcher.state !== "idle" && fetcher.formMethod === "POST"}
            aria-label="Legg til"
         >
            <Plus />
         </Button>
      </li>
   );
};
