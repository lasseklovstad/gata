import { useState } from "react";
import { createPortal } from "react-dom";

import type { User } from "~/.server/db/user";
import { AvatarUser } from "~/components/AvatarUser";
import { AvatarUserList } from "~/components/AvatarUserList";
import { Button } from "~/components/ui/button";
import { Dialog, DialogCloseButton, DialogHeading } from "~/components/ui/dialog";
import { useDialog } from "~/utils/dialogUtils";

type Props = {
   optionText: string;
   voters: User[];
};

export const PollVoters = ({ optionText, voters }: Props) => {
   const [isOpen, setIsOpen] = useState(false);
   return (
      <>
         <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1"
            aria-label={`Se hvem som har stemt på ${optionText} (${voters.length})`}
            onClick={() => setIsOpen(true)}
         >
            <AvatarUserList aria-label="Brukere som har stemt" users={voters} />
            <span className="text-xs">{voters.length}</span>
         </Button>
         {/* The list is hidden on wide screens. Inside it, an open dialog would disappear but still block the page */}
         {isOpen
            ? createPortal(
                 <PollVotersDialog optionText={optionText} voters={voters} onClose={() => setIsOpen(false)} />,
                 document.body
              )
            : null}
      </>
   );
};

const PollVotersDialog = ({ optionText, voters, onClose }: Props & { onClose: () => void }) => {
   const { dialogRef, close } = useDialog({ defaultOpen: true });
   return (
      <Dialog ref={dialogRef} onClose={onClose}>
         <DialogHeading>
            Har stemt på {optionText} ({voters.length})
         </DialogHeading>
         <DialogCloseButton onClose={close} />
         <ul className="flex flex-col gap-2">
            {voters.map((user) => (
               <li key={user.id} className="flex gap-2 items-center">
                  <AvatarUser user={user} />
                  {user.name}
               </li>
            ))}
         </ul>
      </Dialog>
   );
};
