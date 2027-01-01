import { describe, expect, it } from "vitest";

import { getPushLostId } from "./pushLost";

const phone = "https://push.example.com/phone";
const laptop = "https://push.example.com/laptop";
const pushLostAt = new Date("2027-01-01T12:00:00Z");

describe("getPushLostId", () => {
   it("finds a device that lost push while another device has it", () => {
      expect(getPushLostId({ browserEndpoint: laptop, serverEndpoints: [phone], pushLostAt: null })).toBe(laptop);
   });

   it("leaves a device with working push alone", () => {
      expect(getPushLostId({ browserEndpoint: phone, serverEndpoints: [laptop, phone], pushLostAt: null })).toBeNull();
   });

   it("leaves a device without push alone when the user hasn't lost it", () => {
      expect(getPushLostId({ browserEndpoint: null, serverEndpoints: [phone], pushLostAt: null })).toBeNull();
   });

   it("finds the loss when the browser has dropped the subscription too", () => {
      expect(getPushLostId({ browserEndpoint: null, serverEndpoints: [], pushLostAt })).toBe(pushLostAt.toISOString());
   });

   it("waits until it knows what the browser has", () => {
      expect(getPushLostId({ browserEndpoint: undefined, serverEndpoints: [], pushLostAt })).toBeNull();
   });
});
