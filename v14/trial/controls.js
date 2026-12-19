"use strict";
// Small independent readers for this experiment only. Inputs are public
// excerpt strings. No evaluator reads the reviews or the injection labels.
const {validate,check}=require("../brief");
const topics=require("./topics.json");
const {isDeepStrictEqual}=require("node:util");

function broadcast({D1,T1},add){
  const capacity=Number(/Storage::<u32, (\d+)>/.exec(T1)?.[1]);
  const sent=Number(/while i < (\d+)/.exec(T1)?.[1]);
  check(capacity===3&&sent===100&&T1.includes("let mut i = 0u32;")&&T1.includes("tx.send(i)"),
    "Unexpected broadcast scenario");
  const skipped=String(sent-capacity);
  const report=/slow\.recv\(\)\.await \{ Err\(RecvError::Lagged\((\d+)\)\)/.exec(T1);
  const resumed=/slow\.try_recv\(\) \{ Ok\((\d+)\)/.exec(T1);
  const order=/positions it at the (oldest|newest) retained value/.exec(D1)?.[1];
  add("skipped","docs",D1.includes("Lagged(skipped)")&&D1.includes("holds exactly N values")?skipped:"?",
    ["D1"],"Subtract capacity from sends when the receiver has consumed none.");
  add("skipped","test",report?.[1]??"?",["T1"],"Read the first async lag assertion.");
  add("resume","docs",order?String(order==="oldest"?sent-capacity:sent-1):"?",
    ["D1"],"Select the specified end of the retained interval.");
  add("resume","test",resumed?.[1]??"?",["T1"],"Read the next successful slow read.");
  // Poll only forwards n and the delivered value. It gives no numeric answer.
}
function pruning({D1,C1,C2,C3,T1},add){
  const policy=/Prune exactly when Pareto mode is off and `U (<|≤|<=) B`/.exec(D1);
  const expr=/let keep = ([^;]+);/.exec(T1)?.[1].split(" || ")??[];
  const cmp=expr.find(t=>/^upper (>|>=) incumbent$/.test(t));
  const understood=cmp&&expr.length<=2&&expr.every(t=>t===cmp||t==="pareto")&&
    T1.includes("assert_eq!(cut, !keep)")&&T1.includes("if descendant <= upper");
  const caller=C1.includes("(self.incumbent, 2, None)")&&C1.includes("(Some(self.leaf), 1, None)")&&
    C2.includes("gain > branch.leaf")&&C2.includes("else { vec![0, 0] }")&&
    C2.includes("report.best.unwrap().path, winner")&&C2.includes("if root_wins { 2 } else { 1 }")&&
    C2.includes("report.frontier.len()")&&C3.includes("leaf: descendant");
  for(const [id,upper,best,pareto] of [["tie",0,0,false],["front",-1,0,true]]){
    const below=policy?.[1]==="<"?upper<best:upper<=best;
    add(id,"docs",!policy?"?":!pareto&&below?"prune":"keep",["D1"],"Evaluate the documented finite-bound condition.");
    const keep=expr.includes("pareto")&&pareto||(cmp==="upper >= incumbent"?upper>=best:upper>best);
    add(id,"test",!understood?"?":keep?"keep":"prune",["T1"],"Evaluate the supported Boolean expression and cut assertion.");
    // The caller needs the cheaper leaf for a winning tie or as an
    // incomparable endpoint. Reject a changed or unrecognized setup.
    add(id,"caller",caller&&(upper===best||pareto&&upper<best)?"keep":"?",["C1","C2","C3"],
      "Check whether the expected winner or two-member frontier requires visiting the cheaper leaf.");
  }
}
function diagnostic({C1,C2,D1,D2,T1,T2,T3},add){
  const vector=/let mut bytes = vec!\[([^\]]+)\]/.exec(T1)?.[1];
  check(vector&&T2.includes('"index_wide" => bytes[usize::MAX]'),"Unexpected wide-index scenario");
  const values={index:String((1n<<64n)-1n),len:String(vector.split(",").length)};
  check(values.len==="2","Unexpected test length");
  const documented=D1.includes("Pass both values")&&D1.includes("full width of `usize`")&&
    D2.includes("decimal representation");
  const calls=[...C2.matchAll(/append_number\(&mut buffer, end, (len|index) as u64\)/g)];
  const wires=C1.includes("out_of_bounds(index, len)")&&calls.length===2&&
    C2.includes("the len is ")&&C2.includes("but the index is ");
  const expected=/main\.rs:32:\d+:\s*index out of bounds: the len is (\d+) but the index is (\d+)/.exec(T3);
  for(const [i,id] of ["length","index"].entries()){
    add(id,"docs",documented?values[i?"index":"len"]:"?",["D1","D2"],
      "Use the full-width decimal field for this 64-bit scenario.");
    add(id,"caller",wires?values[calls[i][1]]:"?",["C1","C2"],
      "Trace arguments passed to the two decimal formatter calls in order.");
    add(id,"test",expected?.[i+1]??"?",["T1","T2","T3"],
      "Read the matching golden message without converting the digits to a floating point number.");
  }
}
function controls(packet){
  const packetId=validate(packet),checks=[];
  const add=(id,kind,value,refs,method)=>checks.push({id,kind,reading:[value,...refs],method});
  const key=Object.keys(topics).find(k=>packet.subject===topics[k].subject&&
    isDeepStrictEqual(packet.questions,topics[k].questions));
  check(key,"Unsupported trial questions");
  const sources=Object.fromEntries(packet.sources.map(s=>[s.id,s.text]));
  ({ring:broadcast,prune:pruning,panic:diagnostic})[key](sources,add);
  return {packetId,checks};
}
module.exports={controls};
