"use strict";
const {validate,digest,check}=require("../v15/brief");
const {infer:decide}=require("../v15/infer");
const {controls}=require("./checks");

function infer(packet,pin,pair){
  check(arguments.length===3,"External control receipts are disabled");
  check(validate(packet)===pin,"Packet pin mismatch");
  const receipt=controls(packet);
  const report=decide(packet,pin,pair,receipt,digest(receipt));
  return {...report,version:"0.16.0",scope:"One host-scoped observable. The reader checks local syntax, not reachability or whole-program correctness."};
}
module.exports={infer};
