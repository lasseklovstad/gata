import type { User } from "~/.server/db/user";
import { Label } from "~/components/ui/label";

import { PollVoters } from "./PollVoters";

type Props<OptionType> = {
   renderOptionHeader: (option: OptionType) => string;
   options: OptionType[];
   type: "checkbox" | "radio";
   disabled: boolean;
   users: User[];
   loggedInUser: User;
   pollVotes: { pollOptionId: number; userId: string }[];
   isAnonymous: boolean;
   numberOfVotes: number;
   onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
   id: string;
   describedBy?: string;
};

export const PollFormList = <OptionType extends { id: number; numberOfVotes: number }>({
   options,
   renderOptionHeader,
   type,
   disabled,
   pollVotes,
   loggedInUser,
   users,
   isAnonymous,
   numberOfVotes,
   onChange,
   id,
   describedBy,
}: Props<OptionType>) => {
   const usersThatHasVoted = users.filter((u) => !!pollVotes.find((vote) => vote.userId === u.id));
   return (
      <ul className="space-y-2" aria-labelledby={id} aria-describedby={describedBy}>
         {options.map((option) => {
            const checked = !!pollVotes.find(
               (vote) => vote.pollOptionId === option.id && loggedInUser.id === vote.userId
            );
            const usersSelectedThisOption = usersThatHasVoted.filter((user) =>
               pollVotes.find((vote) => vote.pollOptionId === option.id && user.id === vote.userId)
            );
            const optionText = renderOptionHeader(option);
            const inputId = `${id}-list-option-${option.id}`;
            const percentOfVotes = (option.numberOfVotes / numberOfVotes) * 100;
            return (
               <li key={option.id} className="relative py-4 px-2 flex gap-3 items-center">
                  <input
                     id={inputId}
                     name="options"
                     defaultChecked={checked}
                     value={option.id}
                     className="relative z-10 cursor-pointer size-6 shrink-0"
                     type={type}
                     disabled={disabled}
                     onChange={onChange}
                  />
                  <div className="w-full">
                     <div className="flex justify-between items-center gap-2 min-h-8 mb-1">
                        {/* after:inset-0 makes the whole row toggle the vote, except the voters button above it */}
                        <Label htmlFor={inputId} className="cursor-pointer after:absolute after:inset-0">
                           {optionText}
                        </Label>
                        {!isAnonymous && usersSelectedThisOption.length > 0 ? (
                           <div className="relative z-10">
                              <PollVoters optionText={optionText} voters={usersSelectedThisOption} />
                           </div>
                        ) : (
                           <span className="text-xs">{option.numberOfVotes}</span>
                        )}
                     </div>
                     <div className="w-full bg-slate-100 h-2 rounded overflow-hidden">
                        <div
                           style={{ width: isNaN(percentOfVotes) ? 0 : `${percentOfVotes}%` }}
                           className="bg-primary h-2 transition-all duration-1000"
                        />
                     </div>
                  </div>
               </li>
            );
         })}
      </ul>
   );
};
