/// SCO issue analysis for the buyer's calls (the BUY- Issues raised by OpenOrders.Buying.Calls, whose
/// processName names this process). SCO's Run Issue Analysis job starts it for each analysis run.
/// <ol>
/// <li>Works on the analysis record SCO created for this run (request.issueAnalysisId).</li>
/// <li>Writes the root cause, the impact, the recommendation and the options, priced, into SCO's
/// IssueAnalysis and ActionScenarios (<class>OpenOrders.Buying.CallOptions</class>).</li>
/// <li>Nothing left to decide: saves the analysis and ends.</li>
/// <li>Otherwise hands the Issue to the workflow (saveWorkflowAnalysisToIssue) and asks the buyer
/// through the Interoperability Workflow operation "Open Orders Buyer". The answer comes from the
/// Calls page, which calls SCO's completeissueworkflow API, or from the Workflow inbox.</li>
/// <li>Carries out the option picked (purchase order lines or bill of materials changed through SCO's
/// Data API, each change recorded) and reports the result to SCO, which closes the Issue. Sends each
/// supplier the change as an OASIS UBL OrderChange or OrderCancellation through the operation "Open Orders
/// UBL Out". Then runs the review again, in the background, so every page shows the orders as they now stand.</li>
/// <li>A task that ends with "Cancelled" was replaced by a newer analysis of the Issue (SCO cancels
/// the old task when the analysis is run again): that run ends without touching the Issue.</li>
/// </ol>
Class OpenOrders.BP.CallAnalysis Extends Ens.BusinessProcessBPL [ DependsOn = (OpenOrders.Buying.CallOptions, OpenOrders.UBL.Outbound, OpenOrders.UBL.Message) ]
{

/// The Workflow operation (and role) that stands for the buyer.
Parameter BUYER = "Open Orders Buyer";

XData BPL [ XMLNamespace = "http://www.intersystems.com/bpl" ]
{
<process language='objectscript' request='SC.Core.BP.Message.IssueAnalysisRequest' response='Ens.Response' contextsuperclass='SC.Core.BP.IssueContext' height='1300' width='1000'>
<context>
<property name='case' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value=''/>
</parameters>
</property>
<property name='toDecide' type='%Boolean' instantiate='0'/>
<property name='taskSubject' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value='255'/>
</parameters>
</property>
<property name='taskMessage' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value='2000'/>
</parameters>
</property>
<property name='taskActions' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value='255'/>
</parameters>
</property>
<property name='decision' type='%String' instantiate='0'/>
<property name='decidedBy' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value='128'/>
</parameters>
</property>
<property name='outcome' type='%String' instantiate='0'>
<parameters>
<parameter name='MAXLEN' value='2000'/>
</parameters>
</property>
</context>
<sequence xend='200' yend='1200'>
<assign name='Load the Issue' property='context.issueId' value='request.issueId' action='set' xpos='200' ypos='250'/>
<code name='Use the analysis record of this run' xpos='200' ypos='350'>
<![CDATA[ set existing = ##class(SC.Core.Data.Internal.IssueAnalysis).%OpenId(request.issueAnalysisId)
 if $isobject(existing) set context.analysis = existing]]>
</code>
<assign name='Name the process' property='context.analysis.processName' value='request.targetProcess' action='set' xpos='200' ypos='450'/>
<code name='Price the options' xpos='200' ypos='550'>
<annotation>Root cause, impact and options from the latest purchase order review.</annotation>
<![CDATA[ $$$LOGINFO("Issue "_request.issueId_", analysis "_request.issueAnalysisId)
 set context.toDecide = ##class(OpenOrders.Buying.CallOptions).Fill(context, .case)
 set context.case = case.%ToJSON()
 if context.toDecide {
   set context.taskSubject = $extract(case.task.subject, 1, 255)
   set context.taskMessage = $extract(case.task.message, 1, 2000)
   set context.taskActions = case.task.actions
 }]]>
</code>
<if name='Anything to decide?' condition='context.toDecide' xpos='200' ypos='650' xend='200' yend='1100'>
<false>
<code name='Save the analysis' xpos='335' ypos='800'>
<![CDATA[ set status = context.saveAnalysisToIssue()]]>
</code>
</false>
<true>
<code name='Hand over to the workflow' xpos='65' ypos='800'>
<![CDATA[ set status = context.saveWorkflowAnalysisToIssue()]]>
</code>
<call name='Ask the buyer' target='Open Orders Buyer' async='1' xpos='65' ypos='900'>
<request type='EnsLib.Workflow.TaskRequest'>
<assign property='callrequest.%Subject' value='context.taskSubject' action='set'/>
<assign property='callrequest.%Message' value='context.taskMessage' action='set'/>
<assign property='callrequest.%Actions' value='context.taskActions' action='set'/>
<assign property='callrequest.%Priority' value='context.analysis.urgency' action='set'/>
</request>
<response type='EnsLib.Workflow.TaskResponse'>
<assign property='context.decision' value='callresponse.%Action' action='set'/>
<assign property='context.decidedBy' value='callresponse.%UserName' action='set'/>
</response>
</call>
<sync name='Wait for the answer' calls='Ask the buyer' type='all' xpos='65' ypos='1000'/>
<code name='Carry out the decision' xpos='65' ypos='1100'>
<annotation>Write the agreed changes to SCO, tell SCO the action succeeded (it closes the Issue), review again.</annotation>
<![CDATA[ // A newer analysis of the same Issue cancels this run's task: SCO answers it with "Cancelled". The
 // newer run owns the Issue now, so this one ends without touching it.
 if '$listfind($listfromstring(context.taskActions), context.decision) {
   $$$LOGINFO(request.issueId_": task ended with "_$select(context.decision = "": "no answer", 1: """"_context.decision_"""")_" (replaced by a newer analysis); nothing done")
   quit
 }
 set ok = 1
 try {
   set issue = ##class(SC.Data.Issue).%OpenId(request.issueId)
   set note = $select($isobject(issue): issue.resolutionNote, 1: "")
   set context.outcome = ##class(OpenOrders.Buying.CallOptions).Apply($select($isobject(issue): issue.uid, 1: request.issueId), context.decision, context.decidedBy, note, context.case)
 } catch ex {
   set ok = 0, context.outcome = "Failed: "_ex.DisplayString()
 }
 do ##class(SC.Core.Util.IssueUtil).WorkflowActionStatus(request.issueId, ok)
 if ok {
   do ##class(OpenOrders.Buying.CallOptions).KeepNote(request.issueId)
   // The suppliers hear of the change as UBL documents (OrderChange, OrderCancellation), one per purchase order.
   set ids = ##class(OpenOrders.UBL.Outbound).Queued($select($isobject(issue): issue.uid, 1: request.issueId))
   for i = 1:1:$length(ids, ",") {
     continue:$piece(ids, ",", i)=""
     set sc = process.SendRequestAsync(##class(OpenOrders.UBL.Outbound).#OPERATION, ##class(OpenOrders.UBL.Message).For($piece(ids, ",", i)), 0)
     if $$$ISERR(sc) $$$LOGWARNING("UBL document "_$piece(ids, ",", i)_" not sent: "_$system.Status.GetErrorText(sc))
   }
   // In its own process, so the next call's analysis does not wait for the review.
   job ##class(OpenOrders.Buying.Desk).RefreshAfterDecision()
 }
 $$$LOGINFO(request.issueId_": "_context.outcome)]]>
</code>
</true>
</if>
</sequence>
</process>
}

}
