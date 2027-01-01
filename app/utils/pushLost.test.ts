import { describe, expect, it } from "vitest";

import { getLostEndpoint } from "./pushLost";

const phone = "https://push.example.com/phone";
const laptop = "https://push.example.com/laptop";
const kari = "kari";
const ola = "ola";

describe("getLostEndpoint", () => {
   it("finds a device that lost push while another device has it", () => {
      const device = { userId: kari, endpoint: laptop };
      expect(getLostEndpoint({ userId: kari, browserEndpoint: laptop, serverEndpoints: [phone], device })).toBe(laptop);
   });

   it("finds the loss when the browser has dropped the subscription too", () => {
      const device = { userId: kari, endpoint: laptop };
      expect(getLostEndpoint({ userId: kari, browserEndpoint: null, serverEndpoints: [], device })).toBe(laptop);
   });

   it("finds the loss on a device that had push before devices remembered it", () => {
      expect(getLostEndpoint({ userId: kari, browserEndpoint: laptop, serverEndpoints: [], device: null })).toBe(
         laptop
      );
   });

   it("leaves a device with working push alone", () => {
      const device = { userId: kari, endpoint: phone };
      expect(
         getLostEndpoint({ userId: kari, browserEndpoint: phone, serverEndpoints: [laptop, phone], device })
      ).toBeNull();
   });

   it("leaves a device that never had push alone", () => {
      expect(getLostEndpoint({ userId: kari, browserEndpoint: null, serverEndpoints: [], device: null })).toBeNull();
   });

   it("leaves a user alone when the subscription belongs to someone else who uses the browser", () => {
      const device = { userId: kari, endpoint: laptop };
      expect(getLostEndpoint({ userId: ola, browserEndpoint: laptop, serverEndpoints: [], device })).toBeNull();
   });

   it("leaves a user alone who turned push off, even if the browser kept the subscription", () => {
      const device = { userId: kari, endpoint: null };
      expect(getLostEndpoint({ userId: kari, browserEndpoint: laptop, serverEndpoints: [], device })).toBeNull();
   });
});
