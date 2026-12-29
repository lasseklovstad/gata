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
   const { dialogRef, open, close } = useDialog({ defaultOpen: false });
   return (
      <>
         <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1"
            aria-label={`Se hvem som har stemt på ${optionText} (${voters.length})`}
            onClick={open}
         >
            <AvatarUserList aria-label="Brukere som har stemt" users={voters} />
            <span className="text-xs">{voters.length}</span>
         </Button>
         <Dialog ref={dialogRef}>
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
      </>
   );
};
