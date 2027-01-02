import { href, Link, useLocation } from "react-router";

import type { User } from "~/.server/db/user";

import { SideBar } from "./Sidebar";
import { UnreadBadge } from "./UnreadBadge";
import { UserMenu } from "./UserMenu";
import { isAdmin, isMember } from "../../utils/roleUtils";
import { Button } from "../ui/button";

type ResponsiveAppBarProps = {
   isLoggedIn: boolean;
   loggedInUser: User | undefined;
   unreadChatMessages: number;
};

export const ResponsiveAppBar = ({ isLoggedIn, loggedInUser, unreadChatMessages }: ResponsiveAppBarProps) => {
   const isUserMember = isMember(loggedInUser);
   const isUserAdmin = isAdmin(loggedInUser);
   // New messages are seen right away in the chat, so the number would only flicker there
   const unread = useLocation().pathname === href("/chat") ? 0 : unreadChatMessages;

   const pages: { name: string; url: string; isMember?: boolean; unread?: number }[] = [
      { name: "Hjem", url: href("/home") },
      // Admins who are not members can't read it
      ...(isUserMember ? [{ name: "Prat", url: href("/chat"), unread }] : []),
      { name: "Medlemmer", url: href("/members"), isMember: true },
      { name: "Ansvarsposter", url: href("/responsibility"), isMember: true },
      { name: "Aktuelle dokumenter", url: href("/report"), isMember: true },
      { name: "Tidslinje", url: href("/tidslinje"), isMember: true },
      { name: "Arkiv", url: "https://1drv.ms/f/s!Aimiul1gt9LbrA10geM-AnPDKFoY", isMember: true },
   ];
   const filteredPages = pages.filter((page) => {
      return !page.isMember || isUserMember || isUserAdmin;
   });

   const getRole = () => {
      if (isUserAdmin && isUserMember) {
         return "admin og medlem";
      } else if (isUserMember) {
         return "medlem";
      } else if (isUserAdmin) {
         return "admin";
      }
      return "ingen";
   };

   return (
      // iOS blurs the top of an installed app, unless an element with a solid color is stuck there
      <header className="bg-primary shadow-xl dark:bg-background dark:border-b dark:shadow-none standalone:sticky standalone:top-0 standalone:z-20">
         <div className="py-2 px-4 max-w-[1000px] w-full me-auto ms-auto">
            <div className="flex items-center">
               <Link to="/home" className="mr-2 hidden md:block">
                  <span className="sr-only">Gå hjem</span>
                  <img src="/logo.svg" alt="Hesten blå" className="h-[48px]" />
               </Link>

               <div className="flex grow md:hidden">
                  <SideBar items={filteredPages} unread={unread} />
               </div>
               <Link to="/home" className="grow md:hidden">
                  <span className="sr-only">Gå hjem</span>
                  <img src="/logo.svg" className="h-[40px]" alt="Hesten blå" />
               </Link>

               <div className="grow flex-wrap hidden md:flex gap-1">
                  {filteredPages.map((page) => {
                     if (page.url.startsWith("https")) {
                        return (
                           <Button key={page.url} variant="header" as="a" href={page.url} target="_blank">
                              {page.name}
                           </Button>
                        );
                     }
                     return (
                        <Button key={page.url} variant="header" as={Link} to={page.url}>
                           {page.name}
                           <UnreadBadge count={page.unread} className="ml-2" />
                        </Button>
                     );
                  })}
               </div>

               <UserMenu roleText={getRole()} isAuthenticated={isLoggedIn} loggedInUser={loggedInUser} />
            </div>
         </div>
      </header>
   );
};
